import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import type { Question } from '@edu/ai-engine';
import { buildKatexInlineCss } from '@edu/document-export/node';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildScorm, safeFileName, SCHEMA_FILES, type ScormInput } from '../src/index.js';
import { loadScormAssets, scormPackageDir } from '../src/node.js';

const assets = loadScormAssets(buildKatexInlineCss());

const Q: Question[] = [
  { type: 'mcq', level: 'nhan_biet', stem: 'Nghiệm của $x^2-4=0$ là', options: ['$x=\\pm 2$', '$x=4$', '$x=2$', '$x=-4$'], answerIndex: 0, explanation: '$x^2=4$' },
  { type: 'true_false', level: 'thong_hieu', stem: 'Xét hàm $y=x^3$', statements: [{ text: 'Đồng biến trên $\\mathbb R$', correct: true }, { text: 'Có cực trị', correct: false }, { text: 'Là hàm lẻ', correct: true }, { text: 'Đi qua $(1;2)$', correct: false }], explanation: '' },
  { type: 'short_answer', level: 'van_dung', stem: 'Tính $\\int_0^1 2x\\,dx$', answer: '1', explanation: '' },
  { type: 'fill_blank', level: 'nhan_biet', stem: 'Thủ đô Việt Nam là ___ , số $\\pi \\approx$ ___', answers: ['Hà Nội', '3,14'], explanation: '' },
  { type: 'matching', level: 'thong_hieu', stem: 'Ghép hàm với đạo hàm', pairs: [{ left: '$x^2$', right: '$2x$' }, { left: '$\\sin x$', right: '$\\cos x$' }, { left: '$e^x$', right: '$e^x$' }], explanation: '' },
  { type: 'essay', level: 'van_dung_cao', stem: 'Chứng minh...', rubric: [{ criterion: 'Lập luận', points: 1 }], sampleAnswer: 'Lời giải', explanation: '' },
] as Question[];

const deck = {
  title: 'Phương trình bậc hai',
  theme: 'light' as const,
  slides: [
    { id: 's1', layout: 'title' as const, title: 'Phương trình bậc hai', subtitle: 'Toán 9' },
    { id: 's2', layout: 'content' as const, title: 'Công thức nghiệm', body: '- $\\Delta = b^2-4ac$\n$$x=\\frac{-b\\pm\\sqrt\\Delta}{2a}$$' },
    { id: 's3', layout: 'image' as const, title: 'Đồ thị', imageId: 'img1', imageCaption: 'Parabol' },
  ],
};
// Ảnh PNG 1×1 hợp lệ.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const input = (version: '1.2' | '2004', withDeck = true): ScormInput => ({
  version,
  title: 'Ôn tập: Phương trình bậc hai',
  deck: withDeck ? deck : null,
  quiz: { title: 'Kiểm tra nhanh', questions: Q.map((question) => ({ question })), passPercent: 60 },
});

let work: string;
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'edu-scorm-'));
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

async function extract(zipBytes: Uint8Array, dir: string) {
  const zip = await JSZip.loadAsync(zipBytes);
  for (const [name, f] of Object.entries(zip.files)) {
    if (f.dir) continue;
    const out = join(dir, name);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, await f.async('uint8array'));
  }
  return Object.keys(zip.files).filter((n) => !zip.files[n]!.dir);
}

/** Lược đồ gói (wrapper) nhập mọi namespace để xmllint kiểm tra cả phần mở rộng adlcp/imsss. */
function validate(dir: string, version: '1.2' | '2004') {
  const imports =
    version === '1.2'
      ? [
          ['http://www.imsproject.org/xsd/imscp_rootv1p1p2', 'imscp_rootv1p1p2.xsd'],
          ['http://www.adlnet.org/xsd/adlcp_rootv1p2', 'adlcp_rootv1p2.xsd'],
          // Không nhập imsmd_rootv1p2p1.xsd: lược đồ IMS MD 1.2.1 chính thức có mô hình nội dung không tất định,
          // libxml2 ≥ 2.12 từ chối biên dịch. Manifest chỉ khai báo namespace imsmd, không có phần tử imsmd nào.
        ]
      : [
          ['http://www.imsglobal.org/xsd/imscp_v1p1', 'imscp_v1p1.xsd'],
          ['http://www.adlnet.org/xsd/adlcp_v1p3', 'adlcp_v1p3.xsd'],
          ['http://www.adlnet.org/xsd/adlseq_v1p3', 'adlseq_v1p3.xsd'],
          ['http://www.adlnet.org/xsd/adlnav_v1p3', 'adlnav_v1p3.xsd'],
          ['http://www.imsglobal.org/xsd/imsss', 'imsss_v1p0.xsd'],
        ];
  if (version === '1.2') {
    // ims_xml.xsd chính thức (IMS) khai báo xmlns mặc định = namespace "xml" — Namespaces in XML cấm điều này và
    // libxml2 ≥ 2.12 báo lỗi. Chỉ sửa bản sao tạm để kiểm thử (bỏ khai báo thừa, targetNamespace giữ nguyên);
    // tệp trong gói SCORM vẫn là bản gốc của IMS/ADL.
    const xmlXsd = join(dir, 'ims_xml.xsd');
    writeFileSync(xmlXsd, readFileSync(xmlXsd, 'utf8').replace('<xsd:schema xmlns="http://www.w3.org/XML/1998/namespace"', '<xsd:schema'));
  }
  writeFileSync(
    join(dir, '_all.xsd'),
    `<?xml version="1.0"?><xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema">${imports.map(([ns, f]) => `<xsd:import namespace="${ns}" schemaLocation="${f}"/>`).join('')}</xsd:schema>`,
  );
  return execFileSync('xmllint', ['--noout', '--nonet', '--schema', join(dir, '_all.xsd'), join(dir, 'imsmanifest.xml')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

describe('buildScorm', () => {
  for (const version of ['1.2', '2004'] as const) {
    it(`SCORM ${version}: manifest hợp lệ theo XSD chính thức, liệt kê đủ tệp`, async () => {
      const r = await buildScorm(input(version), assets, { images: new Map([['img1', PNG]]), identifier: `T-${version}` });
      expect(r.fileName).toBe(`On-tap-Phuong-trinh-bac-hai-scorm${version === '1.2' ? '12' : '2004'}.zip`);
      expect(r.slideCount).toBe(3);
      expect(r.questionCount).toBe(5);
      expect(r.warnings.some((w) => w.includes('Câu 6 (tự luận) bị bỏ qua'))).toBe(true);
      const dir = join(work, `v${version}`);
      const names = await extract(r.zip, dir);
      expect(names).toContain('imsmanifest.xml');
      for (const f of SCHEMA_FILES[version]) expect(names).toContain(f);
      for (const f of ['index.html', 'assets/content.js', 'assets/player.js', 'assets/katex.css', 'images/1.png']) expect(names).toContain(f);
      const out = (() => {
        try {
          validate(dir, version);
          return 'ok';
        } catch (e) {
          return String((e as { stderr?: string }).stderr ?? e);
        }
      })();
      expect(out).toBe('ok');
      const manifest = await readFile(join(dir, 'imsmanifest.xml'), 'utf8');
      // Mọi tệp nội dung của SCO đều có trong <file href>.
      for (const f of names.filter((n) => !n.endsWith('.xsd') && n !== 'imsmanifest.xml' && n !== '_all.xsd')) expect(manifest).toContain(`<file href="${f}"/>`);
      if (version === '1.2') expect(manifest).toContain('<adlcp:masteryscore>60</adlcp:masteryscore>');
      else expect(manifest).toContain('<imsss:minNormalizedMeasure>0.60</imsss:minNormalizedMeasure>');
      // Nội dung tự chứa: không tham chiếu mạng.
      const html = await readFile(join(dir, 'index.html'), 'utf8');
      expect(html).not.toMatch(/https?:\/\//);
      const content = await readFile(join(dir, 'assets/content.js'), 'utf8');
      expect(content).toContain('katex-mathml');
    });
  }

  it('từ chối gói rỗng và bài kiểm tra chỉ có tự luận', async () => {
    await expect(buildScorm({ version: '1.2', title: 'X' }, assets)).rejects.toThrow(/ít nhất bài trình chiếu hoặc bài kiểm tra/);
    await expect(buildScorm({ version: '1.2', title: 'X', quiz: { questions: [{ question: Q[5]! }] } }, assets)).rejects.toThrow(/không còn câu nào/);
  });

  it('safeFileName bỏ dấu tiếng Việt', () => {
    expect(safeFileName('Đạo hàm & ứng dụng')).toBe('Dao-ham-ung-dung');
    expect(safeFileName('???')).toBe('bai-hoc');
  });

  it('tài nguyên đọc từ thư mục package', () => {
    expect(scormPackageDir()).toMatch(/packages[\\/]scorm$/);
    expect(assets.playerJs).toContain('API_1484_11');
  });
});

// ---------------- Chạy thử trình phát với LMS giả lập (API JS tối thiểu, kiểm tra từ vựng dữ liệu) ----------------
// Đây là bộ giả lập phía kiểm thử để kiểm tra nhanh; kiểm thử trên LMS thật (Moodle) nằm ở tests/e2e/scorm-moodle.e2e.cjs.

const LMS_STUB = `
window.calls = [];
window.data = {};
function rec(fn, k, v) { window.calls.push([fn, k, v]); }
var V12 = /^(cmi\\.core\\.(lesson_status|lesson_location|score\\.(raw|min|max)|session_time|exit|entry|lesson_mode|student_name)|cmi\\.suspend_data|cmi\\.interactions\\.(_count|\\d+\\.(id|type|student_response|result|weighting)))$/;
var V04 = /^(cmi\\.(completion_status|success_status|location|suspend_data|session_time|exit|entry|mode|learner_name|score\\.(raw|min|max|scaled))|cmi\\.interactions\\.(_count|\\d+\\.(id|type|learner_response|result|weighting)))$/;
var init = false, done = false;
window.API = {
  LMSInitialize: function () { init = true; rec('init'); return 'true'; },
  LMSGetValue: function (k) { rec('get', k); if (!V12.test(k)) return ''; if (k === 'cmi.core.lesson_status') return window.data[k] || 'not attempted'; if (k === 'cmi.core.lesson_mode') return 'normal'; if (k === 'cmi.interactions._count') return '0'; return window.data[k] || ''; },
  LMSSetValue: function (k, v) { rec('set', k, v); if (!init || done) return 'false'; if (!V12.test(k)) throw new Error('Phần tử không hợp lệ ' + k); window.data[k] = v; return 'true'; },
  LMSCommit: function () { rec('commit'); return 'true'; },
  LMSFinish: function () { done = true; rec('finish'); return 'true'; },
  LMSGetLastError: function () { return '0'; }, LMSGetErrorString: function () { return ''; }, LMSGetDiagnostic: function () { return ''; }
};
window.API_1484_11 = {
  Initialize: function () { init = true; rec('init'); return 'true'; },
  GetValue: function (k) { rec('get', k); if (!V04.test(k)) return ''; if (k === 'cmi.completion_status') return window.data[k] || 'unknown'; if (k === 'cmi.mode') return 'normal'; return window.data[k] || ''; },
  SetValue: function (k, v) { rec('set', k, v); if (!init || done) return 'false'; if (!V04.test(k)) throw new Error('Phần tử không hợp lệ ' + k); window.data[k] = v; return 'true'; },
  Commit: function () { rec('commit'); return 'true'; },
  Terminate: function () { done = true; rec('finish'); return 'true'; },
  GetLastError: function () { return '0'; }, GetErrorString: function () { return ''; }, GetDiagnostic: function () { return ''; }
};
`;

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.xml': 'application/xml' };

describe('trình phát SCO (Chromium + LMS giả lập)', () => {
  let server: Server;
  let base: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let browser: any;

  beforeAll(async () => {
    for (const v of ['1.2', '2004'] as const) {
      const r = await buildScorm(input(v), assets, { images: new Map([['img1', PNG]]), rng: () => 0.42 });
      await extract(r.zip, join(work, 'run', v));
    }
    const noLms = await buildScorm(input('1.2', false), assets);
    await extract(noLms.zip, join(work, 'run', 'nolms'));
    writeFileSync(join(work, 'run', 'launch.html'), `<!DOCTYPE html><html><head><meta charset="utf-8"><script>${LMS_STUB}</script></head><body style="margin:0"><iframe id="sco" style="width:1200px;height:900px;border:0"></iframe></body></html>`);
    server = createServer((req, res) => {
      const p = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^([/\\])+/, '');
      const f = join(work, 'run', p);
      readFile(f)
        .then((b) => {
          res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
          res.end(b);
        })
        .catch(() => {
          res.writeHead(404);
          res.end();
        });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const require = createRequire(import.meta.url);
    const { chromium } = require('playwright');
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  async function run(version: '1.2' | '2004') {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.goto(`${base}/launch.html`);
    await page.evaluate((v: string) => ((document.getElementById('sco') as HTMLIFrameElement).src = `${v}/index.html`), version);
    const f = page.frameLocator('#sco');
    await f.getByTestId('lms-status').filter({ hasText: 'Đang ghi kết quả' }).waitFor();
    await expect.poll(() => f.getByTestId('slide-count').textContent()).toBe('1 / 3');
    await f.getByRole('button', { name: 'Tiếp ›' }).click();
    await f.getByRole('button', { name: 'Tiếp ›' }).click();
    await f.getByRole('button', { name: 'Làm bài kiểm tra' }).click();
    // Câu 1 đúng (A), câu 2: 3/4 ý đúng, câu 3 đúng ("1,0"), câu 4: 1/2 chỗ trống, câu 5 sai hết.
    await f.locator('label.opt').first().click();
    const tf = f.locator('.tfr');
    await tf.nth(0).getByText('Đúng').click();
    await tf.nth(1).getByText('Sai').click();
    await tf.nth(2).getByText('Đúng').click();
    await tf.nth(3).getByText('Đúng').click();
    await f.getByLabel('Câu trả lời câu 3').fill('1,0');
    await f.getByLabel('Câu 4 chỗ trống 1').fill('  hà nội ');
    await f.getByLabel('Câu 4 chỗ trống 2').fill('3,15');
    page.on('dialog', (d: { accept: () => void }) => d.accept());
    await f.getByRole('button', { name: 'Nộp bài' }).click();
    // Điểm: 1 + 0,5 + 1 + 0,5 + 0 = 3/5 = 60% => Đạt (ngưỡng 60).
    await expect.poll(() => f.getByTestId('result').textContent()).toContain('60%');
    expect(await f.getByTestId('result').textContent()).toContain('ĐẠT');
    expect(await f.getByTestId('feedback').count()).toBe(5);
    await page.evaluate(() => ((document.getElementById('sco') as HTMLIFrameElement).src = 'about:blank'));
    await expect.poll(() => page.evaluate(() => (window as unknown as { calls: unknown[][] }).calls.some((c) => c[0] === 'finish'))).toBe(true);
    const data = (await page.evaluate(() => (window as unknown as { data: Record<string, string> }).data)) as Record<string, string>;
    expect(errors).toEqual([]);
    await page.close();
    return data;
  }

  it('SCORM 1.2: ghi lesson_status, điểm, thời gian, interactions', async () => {
    const d = await run('1.2');
    expect(d['cmi.core.lesson_status']).toBe('passed');
    expect(d['cmi.core.score.raw']).toBe('60');
    expect(d['cmi.core.score.max']).toBe('100');
    expect(d['cmi.core.session_time']).toMatch(/^\d{2,4}:\d{2}:\d{2}(\.\d{1,2})?$/);
    expect(d['cmi.core.exit']).toBe('');
    expect(d['cmi.core.lesson_location']).toBe('2');
    expect(d['cmi.interactions.0.result']).toBe('correct');
    expect(d['cmi.interactions.1.result']).toBe('wrong');
    expect(d['cmi.interactions.2.student_response']).toBe('1,0');
    expect(d['cmi.interactions.4.type']).toBe('fill-in');
    expect(d['cmi.suspend_data']!.length).toBeLessThanOrEqual(4096);
    expect(JSON.parse(d['cmi.suspend_data']!).submitted).toBe(true);
  });

  it('SCORM 2004: completion/success_status, score.scaled, thời gian ISO 8601', async () => {
    const d = await run('2004');
    expect(d['cmi.completion_status']).toBe('completed');
    expect(d['cmi.success_status']).toBe('passed');
    expect(d['cmi.score.scaled']).toBe('0.6');
    expect(d['cmi.score.raw']).toBe('60');
    expect(d['cmi.session_time']).toMatch(/^PT\d+H\d+M[\d.]+S$/);
    expect(d['cmi.exit']).toBe('normal');
    expect(d['cmi.interactions.1.result']).toBe('incorrect');
    expect(d['cmi.interactions.0.type']).toBe('other');
  });

  it('mở trực tiếp không có LMS: báo rõ kết quả không được ghi', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/nolms/index.html`);
    await expect.poll(() => page.getByTestId('lms-status').textContent()).toContain('kết quả KHÔNG được ghi');
    // Không có slide: vào thẳng bài kiểm tra.
    expect(await page.getByRole('button', { name: 'Nộp bài' }).count()).toBe(1);
    await page.close();
  });
});
