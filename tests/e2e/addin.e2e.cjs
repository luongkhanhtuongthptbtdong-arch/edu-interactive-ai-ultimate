/**
 * E2E task pane PowerPoint Add-in, chạy trên máy chủ thật (/addin/) trong Chromium.
 *
 * LƯU Ý TRUNG THỰC: môi trường kiểm thử không có Microsoft PowerPoint. Tệp office.js của Microsoft được THAY
 * bằng một bộ giả lập (stub) ghi lại các lệnh Office.js mà task pane gọi (setSelectedDataAsync, PowerPoint.run,
 * slides.add, shapes.addTextBox, goToByIdAsync) để kiểm tra logic task pane + tích hợp máy chủ. Việc hiển thị thật
 * trong PowerPoint (Windows/web) CHƯA được kiểm thử ở đây.
 *
 *   node tests/e2e/addin.e2e.cjs     (máy chủ chạy ở EDU_SERVER_URL, đã build apps/powerpoint-addin)
 */
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n    ${e.message}`);
    throw e;
  }
};
async function http(method, p, body, headers = {}) {
  const r = await fetch(`${SERVER}${p}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

/** Bộ giả lập Office.js (thay cho https://appsforoffice.microsoft.com/lib/1/hosted/office.js). */
const officeStub = (caps) => `
window.__calls = [];
window.__slides = [{ shapes: [] }];
var CAPS = ${JSON.stringify(caps)};
function rec(c) { window.__calls.push(c); }
window.Office = {
  HostType: { PowerPoint: 'PowerPoint' },
  CoercionType: { Image: 'image', XmlSvg: 'xmlSvg', Text: 'text' },
  AsyncResultStatus: { Succeeded: 'succeeded', Failed: 'failed' },
  GoToType: { Index: 'index' },
  onReady: function () { return Promise.resolve({ host: 'PowerPoint', platform: 'PC' }); },
  context: {
    requirements: { isSetSupported: function (n, v) { return !!CAPS[n] && parseFloat(CAPS[n]) >= parseFloat(v); } },
    document: {
      setSelectedDataAsync: function (data, opts, cb) { rec({ api: 'setSelectedDataAsync', coercionType: opts.coercionType, size: [opts.imageWidth, opts.imageHeight], data: data }); cb({ status: 'succeeded' }); },
      goToByIdAsync: function (id, type, cb) { rec({ api: 'goToByIdAsync', id: id, type: type }); cb({ status: 'succeeded' }); }
    }
  }
};
window.PowerPoint = {
  run: function (fn) {
    var items = window.__slides;
    var ctx = { presentation: { slides: {
      add: function () { items.push({ shapes: [] }); rec({ api: 'slides.add' }); },
      load: function () {},
      get items() { return items.map(function (s) { return { shapes: { addTextBox: function (text, o) { var sh = { text: text, o: o, textFrame: { textRange: { font: {} } } }; s.shapes.push(sh); rec({ api: 'addTextBox', text: text }); return sh; } } }; }); }
    } }, sync: function () { return Promise.resolve(); } };
    return fn(ctx);
  }
};
`;

(async () => {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  const auth = (t) => ({ authorization: `Bearer ${t}` });
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 30, maxDevices: 1, note: 'E2E add-in' }, auth(admin.accessToken));
  const teacher = { email: `gv.addin.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  const reg = await http('POST', '/api/auth/register', { ...teacher, fullName: 'Phạm Thị PowerPoint' });
  const act = await http('POST', '/api/licenses/activate', { licenseKey: lic.created[0].key, device: { fingerprint: 'a'.repeat(64), name: 'PC-ADDIN', platform: 'win32', appVersion: '0.1.0' } }, auth(reg.accessToken));
  assert.ok(act && !act.error, `kích hoạt: ${JSON.stringify(act)}`);
  const sess = await http('POST', '/api/live/sessions', {
    title: 'Ôn tập đạo hàm (PowerPoint)', mode: 'open',
    questions: [
      { question: { type: 'mcq', level: 'nhan_biet', stem: "Đạo hàm của $y = x^3$ là", options: ["$y' = 3x^2$", "$y' = x^2$", "$y' = 3x$", "$y' = x^3$"], answerIndex: 0, explanation: 'BÍ MẬT LỜI GIẢI' } },
      { question: { type: 'short_answer', level: 'van_dung', stem: 'Tính $\\int_0^2 2x\\,dx$.', answer: '4', explanation: '' } },
    ],
  }, auth(reg.accessToken));
  assert.ok(sess.id, JSON.stringify(sess));

  const browser = await chromium.launch();
  const errors = [];
  const open = async (caps, { blockOffice = false } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/office\.js|ERR_FAILED/.test(m.text()) && errors.push(m.text()));
    await page.route('https://appsforoffice.microsoft.com/**', (r) => (blockOffice ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: officeStub(caps) })));
    await page.goto(`${SERVER}/addin/`);
    return page;
  };

  try {
    let page;
    await step('Task pane trong "PowerPoint" (Office.js giả lập): đăng nhập giáo viên, thấy phiên đang mở', async () => {
      page = await open({ PowerPointApi: '1.4', ImageCoercion: '1.2' });
      await page.getByLabel('Email').fill(teacher.email);
      await page.getByLabel('Mật khẩu').fill(teacher.password);
      await page.getByRole('button', { name: 'Đăng nhập' }).click();
      await page.getByRole('button', { name: /Ôn tập đạo hàm \(PowerPoint\)/ }).click();
      await page.getByText('Cập nhật trực tiếp').waitFor();
      assert.equal(await page.getByTestId('join-code').textContent(), sess.joinCode);
      assert.equal(await page.getByTestId('not-in-office').count(), 0);
    });

    await step('Chèn slide "Vào lớp": thêm slide mới rồi chèn ảnh PNG mã + QR', async () => {
      await page.getByRole('button', { name: 'Chèn slide mã vào lớp + QR' }).click();
      await page.getByText('Đã thêm slide "Vào lớp"').waitFor();
      const calls = await page.evaluate(() => window.__calls);
      const img = calls.find((c) => c.api === 'setSelectedDataAsync');
      assert.equal(img.coercionType, 'image');
      assert.deepEqual(img.size, [960, 540]);
      const png = Buffer.from(img.data, 'base64');
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      assert.ok(png.length > 20000, 'ảnh có QR');
      assert.ok(calls.some((c) => c.api === 'slides.add') && calls.some((c) => c.api === 'goToByIdAsync' && c.id === 2));
    });

    await step('Mở câu 1 từ task pane, học sinh trả lời → số đã trả lời cập nhật qua WebSocket', async () => {
      await page.getByRole('listitem', { name: 'Câu 1' }).getByRole('button', { name: 'Mở', exact: true }).click();
      await page.getByTestId('status-1').filter({ hasText: 'Đang mở' }).waitFor();
      const p1 = await http('POST', '/api/play/join', { code: sess.joinCode, name: 'Học sinh A' });
      const st = await http('GET', '/api/play/state', undefined, { 'x-participant-token': p1.token });
      const r = await http('POST', '/api/play/answer', { questionId: st.question.id, answer: { type: 'mcq', choice: 0 } }, { 'x-participant-token': p1.token });
      assert.ok(!r.error, JSON.stringify(r));
      await page.getByTestId('answered-1').filter({ hasText: 'Đã trả lời: 1/1 · Đúng: 1' }).waitFor({ timeout: 10000 });
      await page.getByRole('listitem', { name: 'Câu 1' }).getByRole('button', { name: 'Công bố đáp án' }).click();
      await page.getByTestId('status-1').filter({ hasText: 'Đã công bố' }).waitFor();
      const s2 = await http('GET', '/api/play/state', undefined, { 'x-participant-token': p1.token });
      assert.equal(s2.question.revealed, true);
    });

    await step('Thêm câu hỏi thành slide: hộp chữ chỉnh sửa được, công thức thành Unicode, không lộ đáp án', async () => {
      await page.getByRole('listitem', { name: 'Câu 1' }).getByRole('button', { name: 'Thêm thành slide' }).click();
      await page.getByText(/Đã thêm slide 3: Câu 1/).waitFor();
      const slides = await page.evaluate(() => window.__slides.map((s) => s.shapes.map((x) => x.text)));
      const text = slides[2].join('\n');
      assert.match(text, /Câu 1/);
      assert.match(text, /Đạo hàm của y = x³ là/);
      assert.match(text, /A\. y′ = 3x²/);
      assert.ok(!text.includes('BÍ MẬT'), 'không có lời giải');
      await page.screenshot({ path: path.join(SHOTS, '26-addin-taskpane.png') });
    });

    await step('Chèn công thức: LaTeX → SVG (MathJax) chèn bằng CoercionType.XmlSvg; LaTeX sai báo lỗi', async () => {
      await page.getByRole('tab', { name: 'Chèn công thức' }).click();
      await page.getByRole('img', { name: 'Xem trước công thức' }).waitFor({ timeout: 20000 });
      await page.getByRole('button', { name: 'Chèn công thức vào slide' }).click();
      await page.getByText('Đã chèn công thức (ảnh SVG)').waitFor();
      const svgCall = (await page.evaluate(() => window.__calls)).filter((c) => c.coercionType === 'xmlSvg').pop();
      assert.ok(svgCall.data.startsWith('<svg') && svgCall.data.includes('xmlns="http://www.w3.org/2000/svg"'));
      assert.ok(svgCall.data.includes('<path'), 'glyph là path (không cần phông)');
      assert.ok(!svgCall.data.includes('currentColor'));
      assert.equal(svgCall.size[1], 48);
      await page.screenshot({ path: path.join(SHOTS, '27-addin-formula.png') });
      await page.getByLabel('Công thức LaTeX').fill('\\frac{1}{');
      await page.getByTestId('formula-preview').getByRole('alert').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Chèn công thức vào slide' }).isDisabled(), true);
    });

    await step('PowerPoint cũ (không có PowerPointApi 1.4 / ImageCoercion 1.2): báo rõ và tắt chức năng tương ứng', async () => {
      const p = await open({ ImageCoercion: '1.1' });
      await p.getByTestId('caps-note').waitFor();
      await p.getByRole('tab', { name: 'Chèn công thức' }).click();
      await p.getByRole('img', { name: 'Xem trước công thức' }).waitFor({ timeout: 20000 });
      assert.equal(await p.getByRole('button', { name: 'Chèn công thức vào slide' }).isDisabled(), true);
      await p.context().close();
    });

    await step('Mở ngoài Office (không tải được office.js): cảnh báo, không giả vờ chèn được', async () => {
      const p = await open({}, { blockOffice: true });
      await p.getByTestId('not-in-office').waitFor();
      await p.context().close();
    });

    await step('Không có lỗi JavaScript / CSP trong task pane', async () => assert.deepEqual(errors, []));
    console.log('ALL ADD-IN E2E STEPS PASSED (Office.js giả lập — chưa kiểm thử trong PowerPoint thật)');
    await browser.close();
  } catch {
    await browser.close();
    process.exit(1);
  }
})();
