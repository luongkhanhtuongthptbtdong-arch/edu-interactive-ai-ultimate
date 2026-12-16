/**
 * E2E Giai đoạn 4 (xuất Word/PDF/HTML5, tạo đề theo ma trận, thiết kế trình chiếu + PowerPoint) trên ứng dụng Electron thật + máy chủ thật.
 * Dữ liệu câu hỏi được nạp qua chức năng "Nhập tệp" thật của ngân hàng câu hỏi.
 */
const { _electron } = require('playwright');
const { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const JSZip = require(require.resolve('jszip', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-p4-'));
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
const pdfText = (f) => {
  try {
    return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
  } catch {
    return null; // máy không có poppler-utils: chỉ kiểm tra chữ ký PDF
  }
};

// ---- Ngân hàng câu hỏi mẫu (Toán 12) ----
const item = (chapter, question) => ({ subject: 'Toán', grade: 12, chapter, lesson: '', tags: 'e2e', question });
const bank = [];
for (let k = 1; k <= 10; k++)
  bank.push(item('Ứng dụng đạo hàm', { type: 'mcq', level: 'nhan_biet', stem: `Đạo hàm của hàm số $y = x^{${k + 1}}$ là`, options: [`$y' = ${k + 1}x^{${k}}$`, `$y' = x^{${k}}$`, `$y' = ${k}x^{${k + 1}}$`, `$y' = \\frac{x^{${k + 2}}}{${k + 2}}$`], answerIndex: 0, explanation: `Áp dụng $(x^n)' = nx^{n-1}$.` }));
for (let k = 1; k <= 5; k++)
  bank.push(item('Nguyên hàm – Tích phân', { type: 'mcq', level: 'thong_hieu', stem: `Tính $\\int_0^{${k}} 2x\\,dx$.`, options: [`$${k * k}$`, `$${k * k + 1}$`, `$${k * k + 2}$`, `$${k * k + 3}$`], answerIndex: 0, explanation: `$\\int_0^{${k}} 2x\\,dx = [x^2]_0^{${k}} = ${k * k}$.` }));
for (let k = 1; k <= 4; k++)
  bank.push(item('Ứng dụng đạo hàm', { type: 'true_false', level: 'thong_hieu', stem: `Cho hàm số $f(x) = x^2 - ${2 * k}x$.`, explanation: '', statements: [
    { text: `$f'(x) = 2x - ${2 * k}$.`, correct: true },
    { text: `Hàm số đồng biến trên $(-\\infty; ${k})$.`, correct: false },
    { text: `Giá trị nhỏ nhất của $f(x)$ bằng $-${k * k}$.`, correct: true },
    { text: `Đồ thị đi qua điểm $(1; ${k})$.`, correct: false },
  ] }));
for (let k = 1; k <= 6; k++)
  bank.push(item('Nguyên hàm – Tích phân', { type: 'short_answer', level: 'van_dung', stem: `Tính $\\int_0^{${k}} (3x^2)\\,dx$.`, answer: String(k ** 3), explanation: `$[x^3]_0^{${k}} = ${k ** 3}$` }));

(async () => {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 90, maxDevices: 3, note: 'E2E P4' }, admin.accessToken);
  const teacher = { email: `gv.p4.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  await http('POST', '/api/auth/register', { ...teacher, fullName: 'Trần Thị Xuất Bản' });
  const bankFile = out('ngan-hang.json');
  writeFileSync(bankFile, JSON.stringify({ format: 'edu-interactive.question-bank', version: 1, items: bank }));

  const app = await _electron.launch({ executablePath: electronBin, args: [DESKTOP, '--no-sandbox'], env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER } });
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

  try {
    await step('Giáo viên đăng nhập, kích hoạt và nhập ngân hàng câu hỏi từ tệp', async () => {
      await win.getByLabel('Email').fill(teacher.email);
      await win.getByLabel('Mật khẩu').fill(teacher.password);
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByLabel('Mã bản quyền').fill(lic.created[0].key);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText(/còn \d+ ngày/).first().waitFor();
      await nav('Ngân hàng câu hỏi');
      await stub([bankFile], out('x'));
      await win.getByRole('button', { name: 'Nhập JSON' }).click();
      await win.getByText(/Đã nhập 25 câu/).waitFor();
    });

    await step('Ma trận thiếu câu → báo thiếu cụ thể, không cho tạo đề', async () => {
      await nav('Xuất Word, PowerPoint, PDF');
      await win.getByText('Ngân hàng Toán 12: 25 câu').waitFor();
      await win.getByLabel('Tên bài kiểm tra').fill('Kiểm tra giữa kì I');
      const part1 = win.getByLabel('Phần 1');
      await part1.getByLabel('Số câu').first().fill('11'); // chỉ có 10 câu nhận biết
      await part1.getByText('10 câu — thiếu').waitFor();
      await win.getByRole('button', { name: 'Kiểm tra ma trận' }).click();
      await win.getByText(/Phần 1 – Trắc nghiệm nhiều lựa chọn – mọi chương – Nhận biết: cần 11, còn 10/).waitFor();
      assert.equal(await win.getByRole('button', { name: /mã đề \+ đáp án/ }).isDisabled(), true);
    });

    await step('Tạo 2 mã đề + đáp án (Word + PDF): đủ tệp, công thức OMML, PDF đúng nội dung', async () => {
      await win.getByLabel('Phần 1').getByLabel('Số câu').first().fill('8');
      await win.getByLabel('Số mã đề').fill('2');
      await win.getByLabel('Hạt giống trộn đề (giữ nguyên → tạo lại y hệt)').fill('e2e-seed');
      await win.getByLabel('Dòng 1 tiêu đề trái (Sở GD&ĐT)').fill('SỞ GD&ĐT THỬ NGHIỆM');
      await win.getByLabel('Dòng 2 tiêu đề trái (Trường)').fill('TRƯỜNG THPT E2E');
      await win.getByRole('button', { name: 'Kiểm tra ma trận' }).click();
      await win.getByText(/Đủ 22 câu từ ngân hàng \(25 câu Toán 12\)\. Tổng điểm: 10/).waitFor();
      await stub([userData], out('x'));
      await win.getByRole('button', { name: 'Tạo 2 mã đề + đáp án' }).click();
      await win.getByText(/Đã tạo 6 tệp trong thư mục "Kiểm tra giữa kì I - Toán 12"/).waitFor({ timeout: 120000 });
      await win.screenshot({ path: path.join(SHOTS, '16-export-exam.png') });
      const dir = path.join(userData, 'Kiểm tra giữa kì I - Toán 12');
      const files = readdirSync(dir).sort();
      assert.deepEqual(files, ['Dap an va huong dan cham.docx', 'Dap an va huong dan cham.pdf', 'Ma de 101.docx', 'Ma de 101.pdf', 'Ma de 102.docx', 'Ma de 102.pdf']);
      const zip = await JSZip.loadAsync(readFileSync(path.join(dir, 'Ma de 101.docx')));
      const xml = await zip.file('word/document.xml').async('string');
      assert.ok(xml.includes('<m:oMath>'), 'công thức là OMML');
      assert.ok(xml.includes('Mã đề 101'));
      assert.ok(xml.includes('TRƯỜNG THPT E2E'));
      // (Tính đúng của đáp án sau khi trộn được kiểm ở packages/document-export/test.)
      const keyZip = await JSZip.loadAsync(readFileSync(path.join(dir, 'Dap an va huong dan cham.docx')));
      const keyXml = await keyZip.file('word/document.xml').async('string');
      assert.ok(keyXml.includes('ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM'));
      assert.ok(keyXml.includes('MA TRẬN ĐỀ'));
      for (const f of ['Ma de 101.pdf', 'Dap an va huong dan cham.pdf']) {
        const buf = readFileSync(path.join(dir, f));
        assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
        const txt = pdfText(path.join(dir, f));
        if (txt !== null) {
          if (f.startsWith('Ma de')) {
            assert.match(txt, /Mã đề 101/);
            assert.match(txt, /PHẦN III/);
            assert.match(txt, /Trang 1\/\d/);
          } else assert.match(txt, /Mỗi câu 1 điểm: đúng 1 ý được 0,1 điểm/);
        }
      }
    });

    await step('Tạo lại với cùng hạt giống cho kết quả y hệt (in lại được)', async () => {
      await stub([userData], out('x'));
      await win.getByRole('button', { name: 'Tạo 2 mã đề + đáp án' }).click();
      await win.getByText(/Đã tạo 6 tệp trong thư mục "Kiểm tra giữa kì I - Toán 12 \(2\)"/).waitFor({ timeout: 120000 });
      const a = await (await JSZip.loadAsync(readFileSync(path.join(userData, 'Kiểm tra giữa kì I - Toán 12', 'Ma de 102.docx')))).file('word/document.xml').async('string');
      const b = await (await JSZip.loadAsync(readFileSync(path.join(userData, 'Kiểm tra giữa kì I - Toán 12 (2)', 'Ma de 102.docx')))).file('word/document.xml').async('string');
      assert.equal(a, b);
    });

    await step('Xuất giáo án ra Word, PDF, HTML5', async () => {
      const plan = {
        title: 'Tích phân',
        objectives: { knowledge: ['Hiểu định nghĩa tích phân $\\int_a^b f(x)\\,dx$'], competencies: ['Tư duy và lập luận toán học'], qualities: ['Chăm chỉ'] },
        materials: { teacher: ['Máy chiếu'], students: ['SGK'] },
        activities: Object.fromEntries(
          ['warmUp', 'practice', 'application'].map((k) => [k, { name: k, objective: 'Mục tiêu', content: 'Tính $\\int_0^1 x\\,dx$', product: 'Kết quả $\\frac12$', organization: [{ step: 'Chuyển giao', teacher: 'GV giao', students: 'HS làm' }] }]),
        ),
        worksheet: [{ question: 'Tính $\\int_0^2 x^2\\,dx$', answer: '$\\frac83$' }],
        differentiatedExercises: [],
        assessment: [],
        interactiveQuestions: [],
        assumptions: [],
      };
      plan.activities.knowledge = [plan.activities.warmUp];
      await win.evaluate((content) => window.edu.lessons.save({ title: 'Tích phân', subject: 'Toán', grade: 12, topic: 'Tích phân', content }), plan);
      await win.getByRole('tab', { name: 'Xuất giáo án' }).click();
      for (const [f, label] of [['docx', 'Word'], ['pdf', 'PDF'], ['html', 'HTML5']]) {
        await stub([], out(`giao-an.${f}`));
        await win.getByRole('button', { name: `Xuất Tích phân ra ${label}` }).click();
        await win.getByRole('button', { name: `giao-an.${f}` }).waitFor();
        assert.ok(existsSync(out(`giao-an.${f}`)));
      }
      const html = readFileSync(out('giao-an.html'), 'utf8');
      assert.ok(html.includes('KẾ HOẠCH BÀI DẠY') && html.includes('class="katex"') && html.includes('data:font/woff2;base64,'));
      const lz = await JSZip.loadAsync(readFileSync(out('giao-an.docx')));
      assert.ok((await lz.file('word/document.xml').async('string')).includes('<m:oMath>'));
      assert.equal(readFileSync(out('giao-an.pdf')).subarray(0, 5).toString(), '%PDF-');
      const t = pdfText(out('giao-an.pdf'));
      if (t !== null) assert.match(t, /III\. TIẾN TRÌNH DẠY HỌC/);
    });

    console.log('ALL PHASE 4 E2E STEPS PASSED');
    await app.close();
  } catch {
    await win.screenshot({ path: out('failure.png') }).catch(() => undefined);
    console.log('failure screenshot:', out('failure.png'));
    await app.close().catch(() => undefined);
    process.exit(1);
  }
})();
