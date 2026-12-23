import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { createLocalhostCert, startLocalServer, LOCAL_TEACHER_EMAIL, type LocalServer } from '@edu/server/local';
import https from 'node:https';
import { AddinInstaller, LOCAL_ADDIN_ID } from './addin-install.js';
import PptxGenJS from 'pptxgenjs';
import { allowFirewall, firewallStatus } from './firewall.js';
import { convertToPdf, findSoffice, importPresentation, readPptx } from './pptx-import.js';

interface Step { name: string; ok: boolean; detail?: string }

/**
 * Tự kiểm tra lớp học trên máy này với ĐÚNG các tệp của bản cài đặt (chạy: ứng dụng --self-test-local-server).
 * Dùng trong CI Windows: lõi PostgreSQL WASM nạp từ resources, migrations, trang học sinh /join, luồng giáo viên tạo
 * phiên -> "điện thoại" vào lớp qua địa chỉ mạng -> nộp bài, API giáo viên bị chặn từ mạng, dữ liệu còn sau khi mở lại.
 */
export async function selfTestLocalServer(resourcesDir: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    steps.push({ name, ok, detail });
    if (!ok) throw new Error(`${name}: ${detail ?? 'thất bại'}`);
  };
  const dataDir = await mkdtemp(join(os.tmpdir(), 'edu-selftest-'));
  const nonLoopback = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  const opts = {
    dataDir,
    pgliteAssetsDir: join(resourcesDir, 'pglite'),
    migrationsDir: join(resourcesDir, 'migrations'),
    studentWebDir: join(resourcesDir, 'student-web'),
    port: Number(process.env.EDU_LOCAL_PORT) || 0,
    jwtSecret: randomBytes(48).toString('base64url'),
    aiKeysEncryptionKey: randomBytes(32).toString('base64'),
    preferredAddress: () => nonLoopback,
  };
  const password = randomBytes(24).toString('base64url');
  const call = async (url: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let body: Record<string, unknown>;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      body = { text };
    }
    return { status: res.status, body };
  };
  let s: LocalServer | null = null;
  try {
    const t0 = Date.now();
    s = await startLocalServer(opts);
    check('khởi động máy chủ nhúng + CSDL WASM + migrations', true, `cổng ${s.port}, ${Date.now() - t0} ms`);
    await s.ensureTeacher('Giáo viên kiểm thử', password);
    const login = await call(`${s.localUrl}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
    check('đăng nhập tài khoản giáo viên của máy', login.status === 200, `HTTP ${login.status}`);
    const token = login.body.accessToken as string;
    const created = await call(`${s.localUrl}/api/live/sessions`, {
      method: 'POST',
      token,
      body: { title: 'Tự kiểm tra', mode: 'open', questions: [{ question: { type: 'mcq', level: 'nhan_biet', stem: '1 + 1 = ?', explanation: '', options: ['1', '2', '3', '4'], answerIndex: 1 }, points: 1 }] },
    });
    check('tạo phiên lớp học', created.status === 201, `HTTP ${created.status}`);
    const joinUrl = created.body.joinUrl as string;
    const base = nonLoopback ? `http://${nonLoopback}:${s.port}` : s.localUrl;
    check('link QR dùng địa chỉ mạng của máy', !nonLoopback || joinUrl.startsWith(`${base}/join/`), joinUrl);
    const page = await fetch(`${base}/join/`);
    const html = await page.text();
    check('trang học sinh /join', page.status === 200 && /<div id="root">/.test(html), `HTTP ${page.status}`);
    const asset = html.match(/src="(\/join\/assets\/[^"]+\.js)"/)?.[1];
    check('tệp JS của trang học sinh', !!asset && (await fetch(`${base}${asset}`)).status === 200, asset ?? 'không thấy');
    const join = await call(`${base}/api/play/join`, { method: 'POST', body: { code: created.body.joinCode, name: 'Học sinh A' } });
    check('học sinh vào lớp qua địa chỉ mạng', join.status === 201, `HTTP ${join.status}`);
    const qid = (created.body.questions as { id: string }[])[0]!.id;
    await call(`${s.localUrl}/api/live/sessions/${created.body.id as string}/questions/${qid}/open`, { method: 'POST', token });
    const ans = await call(`${base}/api/play/answer`, { method: 'POST', headers: { 'X-Participant-Token': join.body.token as string }, body: { questionId: qid, answer: { type: 'mcq', choice: 1 } } });
    check('học sinh nộp bài', ans.status === 200, `HTTP ${ans.status}`);

    // Trình chiếu kèm lớp học: slide (ảnh trang PDF) gửi tới điện thoại, chuyển slide, đám mây từ.
    const slideId = (n: number) => `selftest-slide-${n}`;
    const deckSlides = [
      { id: slideId(1), layout: 'picture', title: 'Trang 1', imageId: 'pg:selftest', body: 'Văn bản trang' },
      { id: slideId(2), layout: 'activity', title: 'Khởi động', activity: { type: 'word_cloud', stem: 'Một từ về bài học', maxWords: 1 } },
    ];
    const pres = await call(`${s.localUrl}/api/live/sessions`, {
      method: 'POST',
      token,
      body: { title: 'Tự kiểm tra trình chiếu', mode: 'open', deck: { theme: 'light', slides: deckSlides }, questions: [{ question: deckSlides[1]!.activity, slideIndex: 1 }] },
    });
    check('tạo phiên trình chiếu kèm slide', pres.status === 201 && pres.body.slideCount === 2, `HTTP ${pres.status}`);
    const pid = pres.body.id as string;
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const put = await call(`${s.localUrl}/api/live/sessions/${pid}/assets/${encodeURIComponent('pg:selftest')}`, { method: 'PUT', token, body: { mime: 'image/png', data: PNG } });
    check('tải ảnh slide lên máy chủ lớp học', put.status === 200, `HTTP ${put.status}`);
    const pj = await call(`${base}/api/play/join`, { method: 'POST', body: { code: pres.body.joinCode, name: 'Học sinh B' } });
    const ptok = { 'X-Participant-Token': pj.body.token as string };
    const sl = await call(`${base}/api/play/slide/0`, { headers: ptok });
    check('điện thoại nhận slide đang chiếu', sl.status === 200 && JSON.stringify(sl.body).includes('pg:selftest'), `HTTP ${sl.status}`);
    const img = await fetch(`${base}/api/play/asset/${encodeURIComponent('pg:selftest')}`, { headers: ptok });
    const bytes = Buffer.from(await img.arrayBuffer());
    check('điện thoại tải được ảnh slide', img.status === 200 && bytes.subarray(1, 4).toString() === 'PNG', `HTTP ${img.status}`);
    const ahead = await call(`${base}/api/play/slide/1`, { headers: ptok });
    check('chưa chiếu thì chưa xem trước được', ahead.status === 404, `HTTP ${ahead.status}`);
    await call(`${s.localUrl}/api/live/sessions/${pid}/slide`, { method: 'POST', token, body: { index: 1 } });
    const wq = (pres.body.questions as { id: string }[])[0]!.id;
    await call(`${s.localUrl}/api/live/sessions/${pid}/questions/${wq}/open`, { method: 'POST', token });
    const st = await call(`${base}/api/play/state`, { headers: ptok });
    check('điện thoại theo slide giáo viên chuyển', (st.body.slides as { current?: number } | undefined)?.current === 1, JSON.stringify(st.body.slides ?? null).slice(0, 80));
    const wa = await call(`${base}/api/play/answer`, { method: 'POST', headers: ptok, body: { questionId: wq, answer: { type: 'word_cloud', words: ['Parabol'] } } });
    check('học sinh gửi đám mây từ', wa.status === 200, `HTTP ${wa.status}`);

    if (nonLoopback) {
      const remote = await call(`${base}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
      check('API giáo viên bị chặn từ mạng', remote.status === 403, `HTTP ${remote.status}`);
    }
    await s.close();
    s = await startLocalServer(opts);
    await s.ensureTeacher('Giáo viên kiểm thử', password);
    const relog = await call(`${s.localUrl}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
    const list = await call(`${s.localUrl}/api/live/sessions`, { token: relog.body.accessToken as string });
    check('dữ liệu còn sau khi mở lại', JSON.stringify(list.body).includes('Tự kiểm tra'), `HTTP ${list.status}`);
  } catch (err) {
    if (!steps.some((x) => !x.ok)) steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
  } finally {
    await s?.close().catch(() => undefined);
    await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
  }
  return { ok: steps.length > 0 && steps.every((x) => x.ok), steps };
}

/** Tự kiểm tra nút "Cho phép học sinh kết nối" (CI Windows, tài khoản quản trị không có hộp thoại UAC). */
export async function selfTestFirewall(exePath: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  try {
    const before = await firewallStatus();
    steps.push({ name: 'đọc trạng thái tường lửa', ok: before.applicable, detail: JSON.stringify(before) });
    const after = await allowFirewall(exePath, 8787);
    steps.push({ name: 'thêm quy tắc cho phép', ok: after.allowed, detail: JSON.stringify(after) });
  } catch (err) {
    steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
  }
  return { ok: steps.every((x) => x.ok), steps };
}

/**
 * Tự kiểm tra nhập PowerPoint trên máy đang chạy (CI Windows): tạo một tệp .pptx (tên có dấu), đọc nội dung,
 * gọi PowerPoint qua PowerShell/COM (có PowerPoint: phải ra PDF; không có: phải nhận ra và chuyển cách khác),
 * LibreOffice nếu có, và cách tự đọc tệp khi không có phần mềm chuyển đổi.
 */
export async function selfTestPptx(): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    steps.push({ name, ok, detail });
    if (!ok) throw new Error(`${name}: ${detail ?? 'thất bại'}`);
  };
  const dir = await mkdtemp(join(os.tmpdir(), 'edu-selftest-pptx-'));
  try {
    const pres = new PptxGenJS();
    pres.layout = 'LAYOUT_16x9';
    const a = pres.addSlide();
    a.addText('Bài giảng thử', { x: 0.5, y: 0.4, w: 9, h: 1, fontSize: 36 });
    a.addNotes('Ghi chú của giáo viên');
    const hidden = pres.addSlide();
    hidden.hidden = true;
    hidden.addText('Slide ẩn', { x: 0.5, y: 0.4, w: 9, h: 1 });
    pres.addSlide().addText('Hàm số bậc hai', { x: 0.5, y: 0.4, w: 9, h: 1, fontSize: 32 });
    const file = join(dir, 'Bài giảng thử.pptx');
    await writeFile(file, (await pres.write({ outputType: 'nodebuffer' })) as Buffer);
    check('tạo tệp PowerPoint mẫu (tên có dấu)', true, file);
    const info = await readPptx(await readFile(file));
    check('đọc nội dung tệp .pptx', info.totalSlides === 3 && info.slides[0]!.title === 'Bài giảng thử' && info.slides[0]!.notes === 'Ghi chú của giáo viên' && info.slides[1]!.hidden, info.slides.map((x) => x.title).join(' / '));

    const pp = await convertToPdf(file, ['powerpoint']);
    const ppTry = pp.tried[0];
    const ppPdf = !!pp.pdf && pp.pdf.subarray(0, 5).toString('latin1') === '%PDF-';
    check('Microsoft PowerPoint qua PowerShell/COM', ppPdf || ppTry?.detail === 'máy không có Microsoft PowerPoint' || ppTry?.detail === 'chỉ có trên Windows', ppPdf ? 'có PowerPoint: đã chuyển sang PDF' : (ppTry?.detail ?? 'không chạy'));

    const soffice = findSoffice();
    if (soffice) {
      const lo = await convertToPdf(file, ['libreoffice']);
      check('LibreOffice', !!lo.pdf && lo.pdf.subarray(0, 5).toString('latin1') === '%PDF-', lo.tried[0]?.detail);
    } else {
      check('LibreOffice', true, 'máy không có LibreOffice (bỏ qua)');
    }

    let saved = 0;
    const text = await importPresentation(file, { converters: [], saveImage: async () => `pg:${++saved}` });
    check('không có phần mềm chuyển đổi: tự đọc tệp, bỏ slide ẩn', text.kind === 'slides' && text.slides.length === 2 && text.hiddenSkipped === 1, `${text.kind} · ${text.kind === 'slides' ? text.slides.length : 0} slide`);
    const full = await importPresentation(file, { saveImage: async () => `pg:${++saved}` });
    check('nhập theo thứ tự ưu tiên trên máy này', full.kind === 'pdf' || (full.kind === 'slides' && full.slides.length === 2), `cách dùng: ${full.method}`);
  } catch (err) {
    if (!steps.some((x) => !x.ok)) steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  return { ok: steps.length > 0 && steps.every((x) => x.ok), steps };
}

/**
 * Tự kiểm tra PowerPoint Add-in trên máy này (CI Windows, bản đã cài): chứng chỉ localhost, cổng HTTPS phục vụ task
 * pane từ resources/powerpoint-addin, đăng nhập bằng mã ghép nối, ghi/xóa đăng ký manifest bằng reg.exe (vào khóa
 * thử nghiệm riêng, không đụng cấu hình Office). KHÔNG thêm chứng chỉ vào kho tin cậy (việc đó hiện hộp thoại Windows
 * cho người dùng xác nhận) — chỉ kiểm tra certutil tra cứu được kho.
 */
export async function selfTestAddin(resourcesDir: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    steps.push({ name, ok, detail });
    if (!ok) throw new Error(`${name}: ${detail ?? 'thất bại'}`);
  };
  const get = (url: string, ca: string, method = 'GET', body?: unknown) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const r = https.request(url, { method, ca, headers: body ? { 'content-type': 'application/json' } : {} }, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, text: d }));
      });
      r.on('error', reject);
      r.end(body ? JSON.stringify(body) : undefined);
    });
  const dir = await mkdtemp(join(os.tmpdir(), 'edu-addin-'));
  let s: LocalServer | null = null;
  const testKey = 'HKCU\\Software\\EDU-INTERACTIVE-SelfTest\\WEF\\Developer';
  const inst = new AddinInstaller(dir, { registryKey: testKey });
  try {
    const cert = await createLocalhostCert();
    check('tạo chứng chỉ HTTPS localhost (CA riêng giới hạn localhost)', /BEGIN CERTIFICATE/.test(cert.caPem), cert.thumbprint);
    s = await startLocalServer({
      port: 0,
      jwtSecret: randomBytes(48).toString('base64url'),
      aiKeysEncryptionKey: randomBytes(32).toString('base64'),
      pgliteAssetsDir: join(resourcesDir, 'pglite'),
      migrationsDir: join(resourcesDir, 'migrations'),
      addinWebDir: join(resourcesDir, 'powerpoint-addin'),
      addinTls: { certPem: cert.certPem, keyPem: cert.keyPem, port: 0 },
    });
    check('mở cổng HTTPS cho Add-in', !!s.addinBaseUrl, s.addinBaseUrl ?? s.addinError ?? '');
    const page = await get(`${s.addinBaseUrl}/addin/index.html`, cert.caPem);
    check('task pane phục vụ qua https://localhost từ bản cài', page.status === 200 && /<div id="root"/.test(page.text), `HTTP ${page.status}`);
    await s.ensureTeacher('Giáo viên kiểm thử', randomBytes(24).toString('base64url'));
    const { code } = s.newPairingCode();
    const pair = await get(`${s.addinBaseUrl}/api/auth/pair`, cert.caPem, 'POST', { code });
    check('đăng nhập Add-in bằng mã ghép nối', pair.status === 200 && pair.text.includes('accessToken'), `HTTP ${pair.status}`);
    const r = await inst.install(s.addinBaseUrl!, cert.caPem, cert.thumbprint, { trustCert: false });
    check('ghi manifest + đăng ký bằng reg.exe', await inst.registered(), inst.manifestPath);
    const xml = await readFile(inst.manifestPath, 'utf8');
    check('manifest trỏ tới task pane trên máy này', xml.includes(`${s.addinBaseUrl}/addin/index.html`) && xml.includes(LOCAL_ADDIN_ID));
    check('certutil tra cứu kho chứng chỉ người dùng (chứng chỉ thử chưa được tin cậy)', r.certTrusted === false);
    await inst.uninstall(cert.thumbprint);
    check('gỡ đăng ký Add-in', !(await inst.registered()));
    return { ok: true, steps };
  } catch (err) {
    if (!steps.some((x) => !x.ok)) steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
    return { ok: false, steps };
  } finally {
    await s?.close().catch(() => undefined);
    await inst.uninstall(null).catch(() => undefined);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function writeResult(file: string | undefined, result: unknown) {
  const text = JSON.stringify(result, null, 2);
  console.log(text);
  if (file) await writeFile(file, text, 'utf8');
}
