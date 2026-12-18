/**
 * E2E Giai đoạn 6 — xuất gói SCORM từ ứng dụng Electron thật (+ máy chủ thật để đăng nhập/kích hoạt),
 * kiểm tra manifest bằng XSD chính thức (xmllint), rồi (nếu có MOODLE_URL) tải gói lên Moodle thật
 * bằng tests/e2e/scorm-moodle.e2e.cjs.
 *
 *   node tests/e2e/phase6-scorm.e2e.cjs
 *   MOODLE_URL=http://127.0.0.1:8090 MOODLE_DIR=/opt/lms/moodle node tests/e2e/phase6-scorm.e2e.cjs
 */
const { _electron } = require('playwright');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
// EDU_E2E_PACKAGED=<đường dẫn tệp chạy đã đóng gói> để kiểm thử bản build (tài nguyên lấy từ process.resourcesPath).
const PACKAGED = process.env.EDU_E2E_PACKAGED;
const electronBin = PACKAGED || require(require.resolve('electron', { paths: [DESKTOP] }));
const electronArgs = PACKAGED ? ['--no-sandbox'] : [DESKTOP, '--no-sandbox'];
const JSZip = require(require.resolve('jszip', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-p6-'));
const out = (f) => path.join(userData, f);
const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n    ${e.message}`);
    throw e;
  }
};
async function http(method, p, body, token) {
  const r = await fetch(`${SERVER}${p}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}

const item = (question) => ({ subject: 'Toán', grade: 10, chapter: 'Ôn tập', lesson: '', tags: 'scorm', question });
const bank = [
  item({ type: 'mcq', level: 'nhan_biet', stem: 'Tính $2+2$.', options: ['$3$', '$4$', '$5$', '$6$'], answerIndex: 1, explanation: '$2+2=4$' }),
  item({ type: 'short_answer', level: 'nhan_biet', stem: 'Tính $3 \\cdot 3$.', answer: '9', explanation: '' }),
  item({ type: 'essay', level: 'van_dung', stem: 'Trình bày cách giải phương trình bậc hai.', rubric: [{ criterion: 'Đúng công thức', points: 1 }], sampleAnswer: 'Dùng biệt thức.', explanation: '' }),
];
const deck = {
  title: 'Ôn tập phép tính',
  subject: 'Toán',
  grade: 10,
  theme: 'navy',
  slides: [
    { id: 's1', layout: 'title', title: 'Ôn tập phép tính', subtitle: 'Toán 10', body: '', body2: '', imageId: null, imageCaption: '', quiz: null, notes: '' },
    { id: 's2', layout: 'content', title: 'Công thức nghiệm', subtitle: '', body: '- Biệt thức $\\Delta = b^2 - 4ac$\n$$x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$$', body2: '', imageId: null, imageCaption: '', quiz: null, notes: '' },
  ],
};

function validateManifest(zipPath, version) {
  const dir = mkdtempSync(path.join(tmpdir(), 'edu-scorm-xsd-'));
  execFileSync('unzip', ['-q', zipPath, '-d', dir]);
  const ns =
    version === '1.2'
      ? [['http://www.imsproject.org/xsd/imscp_rootv1p1p2', 'imscp_rootv1p1p2.xsd'], ['http://www.adlnet.org/xsd/adlcp_rootv1p2', 'adlcp_rootv1p2.xsd'], ['http://www.imsglobal.org/xsd/imsmd_rootv1p2p1', 'imsmd_rootv1p2p1.xsd']]
      : [['http://www.imsglobal.org/xsd/imscp_v1p1', 'imscp_v1p1.xsd'], ['http://www.adlnet.org/xsd/adlcp_v1p3', 'adlcp_v1p3.xsd'], ['http://www.adlnet.org/xsd/adlseq_v1p3', 'adlseq_v1p3.xsd'], ['http://www.adlnet.org/xsd/adlnav_v1p3', 'adlnav_v1p3.xsd'], ['http://www.imsglobal.org/xsd/imsss', 'imsss_v1p0.xsd']];
  writeFileSync(path.join(dir, '_all.xsd'), `<?xml version="1.0"?><xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema">${ns.map(([n, f]) => `<xsd:import namespace="${n}" schemaLocation="${f}"/>`).join('')}</xsd:schema>`);
  execFileSync('xmllint', ['--noout', '--nonet', '--schema', path.join(dir, '_all.xsd'), path.join(dir, 'imsmanifest.xml')], { stdio: 'pipe' });
}

(async () => {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 30, maxDevices: 2, note: 'E2E P6' }, admin.accessToken);
  const teacher = { email: `gv.p6.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  await http('POST', '/api/auth/register', { ...teacher, fullName: 'Lê Văn SCORM' });
  const bankFile = out('ngan-hang.json');
  writeFileSync(bankFile, JSON.stringify({ format: 'edu-interactive.question-bank', version: 1, items: bank }));

  const app = await _electron.launch({ executablePath: electronBin, args: electronArgs, env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER } });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1500, height: 940 }).catch(() => undefined);
  const nav = (name) => win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name }).click();
  const stub = (openPaths, savePath) =>
    app.evaluate(
      ({ dialog }, { openPaths, savePath }) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: openPaths });
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath });
      },
      { openPaths, savePath },
    );
  const zips = {};

  try {
    await step('Đăng nhập, kích hoạt, nhập ngân hàng câu hỏi, có bài trình chiếu', async () => {
      await win.getByLabel('Email').fill(teacher.email);
      await win.getByLabel('Mật khẩu').fill(teacher.password);
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByLabel('Mã bản quyền').fill(lic.created[0].key);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText(/còn \d+ ngày/).first().waitFor();
      await nav('Ngân hàng câu hỏi');
      await stub([bankFile], out('x'));
      await win.getByRole('button', { name: 'Nhập JSON' }).click();
      await win.getByText(/Đã nhập 3 câu/).waitFor();
      const r = await win.evaluate((d) => window.edu.decks.save(null, d), deck);
      assert.equal(r.ok, true);
    });

    await step('Trang SCORM: chọn slide + câu hỏi (tự luận không chọn được), đóng gói SCORM 1.2', async () => {
      await nav('Xuất bài giảng eLearning/SCORM');
      await win.getByRole('heading', { name: 'Xuất bài giảng eLearning (SCORM)' }).waitFor();
      const deckSelect = win.getByLabel('Chọn bài trình chiếu');
      await deckSelect.locator('option', { hasText: 'Ôn tập phép tính · 2 slide' }).waitFor({ state: 'attached' });
      await deckSelect.selectOption(await deckSelect.locator('option', { hasText: 'Ôn tập phép tính' }).getAttribute('value'));
      assert.equal(await win.getByLabel('Tiêu đề bài học (hiện trong LMS)').inputValue(), 'Ôn tập phép tính');
      const bankPanel = win.getByRole('region', { name: 'Ngân hàng câu hỏi' });
      await bankPanel.getByText('Tính 3').first().waitFor();
      assert.equal(await bankPanel.getByRole('checkbox').count(), 2, 'tự luận không hiện trong danh sách chọn');
      await bankPanel.getByRole('button', { name: 'Chọn tất cả (2)' }).click();
      await bankPanel.getByRole('button', { name: 'Thêm 2 câu vào bài kiểm tra' }).click();
      const list = win.getByRole('list', { name: 'Câu hỏi đã chọn' });
      await list.getByText('Câu 2').waitFor();
      // Câu trắc nghiệm phải đứng đầu (kịch bản Moodle: câu 1 = trắc nghiệm).
      const first = await list.locator('li').first().textContent();
      if (!first.includes('Trắc nghiệm')) await win.getByRole('button', { name: 'Đưa câu 2 lên' }).click();
      assert.ok((await list.locator('li').first().textContent()).includes('Trắc nghiệm'));
      await win.getByLabel('Điểm đạt (% tổng điểm)').fill('50');
      await stub([], out('goi-scorm-12.zip'));
      await win.getByRole('button', { name: 'Đóng gói SCORM 1.2' }).click();
      await win.getByText(/Đã lưu gói SCORM: .*goi-scorm-12\.zip/).waitFor({ timeout: 60000 });
      await win.getByText(/2 slide, 2 câu hỏi/).waitFor();
      await win.screenshot({ path: path.join(SHOTS, '25-scorm-export.png') });
      zips['1.2'] = out('goi-scorm-12.zip');
    });

    await step('Đóng gói SCORM 2004 3rd Edition', async () => {
      await win.getByLabel('SCORM 2004 3rd Edition').check();
      await stub([], out('goi-scorm-2004.zip'));
      await win.getByRole('button', { name: 'Đóng gói SCORM 2004' }).click();
      await win.getByText(/Đã lưu gói SCORM: .*goi-scorm-2004\.zip/).waitFor({ timeout: 60000 });
      zips['2004'] = out('goi-scorm-2004.zip');
    });

    await step('Gói hợp lệ theo XSD chính thức, tự chứa (không tham chiếu mạng), đủ tệp trong manifest', async () => {
      for (const v of ['1.2', '2004']) {
        validateManifest(zips[v], v);
        const z = await JSZip.loadAsync(readFileSync(zips[v]));
        const manifest = await z.file('imsmanifest.xml').async('string');
        assert.ok(manifest.includes(v === '1.2' ? '<schemaversion>1.2</schemaversion>' : '<schemaversion>2004 3rd Edition</schemaversion>'));
        for (const f of ['index.html', 'assets/content.js', 'assets/player.js', 'assets/katex.css']) {
          assert.ok(z.file(f), `thiếu ${f}`);
          assert.ok(manifest.includes(`<file href="${f}"/>`), `manifest thiếu ${f}`);
        }
        const content = await z.file('assets/content.js').async('string');
        assert.ok(content.includes('katex-mathml'), 'công thức đã biên dịch KaTeX');
        assert.ok(!content.includes('Trình bày cách giải'), 'không có câu tự luận');
        assert.ok(!/https?:\/\//.test(await z.file('index.html').async('string')));
      }
    });

    await app.close();
  } catch {
    await win.screenshot({ path: out('failure.png') }).catch(() => undefined);
    console.log('failure screenshot:', out('failure.png'));
    await app.close().catch(() => undefined);
    process.exit(1);
  }

  if (process.env.MOODLE_URL) {
    console.log('--- Tải gói lên Moodle thật:', process.env.MOODLE_URL);
    mkdirSync(SHOTS, { recursive: true });
    try {
      execFileSync('node', [path.join(__dirname, 'scorm-moodle.e2e.cjs'), zips['1.2'], zips['2004']], { stdio: 'inherit', env: process.env });
    } catch {
      console.log('FAIL Kiểm thử trên Moodle');
      process.exit(1);
    }
  } else {
    console.log('(Bỏ qua bước Moodle: chưa đặt MOODLE_URL — xem DEPLOYMENT.md mục kiểm thử SCORM trên LMS.)');
  }
  console.log('ALL PHASE 6 SCORM E2E STEPS PASSED');
})();
