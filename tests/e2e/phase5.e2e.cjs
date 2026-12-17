/**
 * E2E Giai đoạn 5: lớp học tương tác trực tiếp với ứng dụng giáo viên Electron thật + máy chủ thật
 * + 2 học sinh trên trình duyệt Chromium (giả lập điện thoại) mở trang /join của máy chủ.
 * Kiểm tra: quản lý lớp/học sinh, tạo phiên từ ngân hàng câu hỏi, mã QR, WebSocket thời gian thực,
 * chấm tự động, chấm tay tự luận, công bố đáp án, kết thúc phiên, bảng điểm CSV, thống kê.
 */
const { _electron, chromium, devices } = require('playwright');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-p5-'));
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

const item = (question) => ({ subject: 'Vật lí', grade: 10, chapter: 'Động học', lesson: '', tags: 'e2e-p5', question });
const bank = [
  item({ type: 'mcq', level: 'nhan_biet', stem: 'Đơn vị của vận tốc trong hệ SI là', options: ['km/h', 'm/s', 'm/s²', 'N'], answerIndex: 1, explanation: 'Vận tốc = quãng đường / thời gian, đơn vị $\\mathrm{m/s}$.' }),
  item({ type: 'true_false', level: 'thong_hieu', stem: 'Một vật chuyển động thẳng đều với $v = 5\\,\\mathrm{m/s}$.', explanation: '', statements: [
    { text: 'Gia tốc của vật bằng 0.', correct: true },
    { text: 'Sau 2 s vật đi được 12 m.', correct: false },
    { text: 'Đồ thị $x(t)$ là đường thẳng.', correct: true },
    { text: 'Vận tốc tăng dần theo thời gian.', correct: false },
  ] }),
  item({ type: 'essay', level: 'van_dung_cao', stem: 'Giải thích vì sao khi xe phanh gấp, người ngồi trên xe bị chúi về phía trước.', explanation: '', rubric: [{ criterion: 'Nêu quán tính', points: 0.5 }, { criterion: 'Giải thích đúng hướng', points: 0.5 }], sampleAnswer: 'Do quán tính, người tiếp tục chuyển động về phía trước.' }),
  item({ type: 'matching', level: 'thong_hieu', stem: 'Ghép đại lượng với đơn vị.', explanation: '', pairs: [{ left: 'Quãng đường', right: 'mét' }, { left: 'Thời gian', right: 'giây' }, { left: 'Gia tốc', right: 'mét trên giây bình phương' }] }),
];

(async () => {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 90, maxDevices: 3, note: 'E2E P5' }, admin.accessToken);
  const teacher = { email: `gv.p5.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  await http('POST', '/api/auth/register', { ...teacher, fullName: 'Lê Văn Trực Tiếp' });
  const bankFile = out('ngan-hang.json');
  writeFileSync(bankFile, JSON.stringify({ format: 'edu-interactive.question-bank', version: 1, items: bank }));

  const app = await _electron.launch({ executablePath: electronBin, args: [DESKTOP, '--no-sandbox'], env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER } });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1500, height: 940 }).catch(() => undefined);
  const browser = await chromium.launch();
  const nav = (name) => win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name }).click();
  const stub = (openPaths, savePath) =>
    app.evaluate(
      ({ dialog }, { openPaths, savePath }) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: openPaths });
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath });
      },
      { openPaths, savePath },
    );
  let code = '';
  let students = [];
  let teacherToken = '';
  const phones = [];

  try {
    await step('Giáo viên đăng nhập, kích hoạt bản quyền, nhập ngân hàng câu hỏi', async () => {
      await win.getByLabel('Email').fill(teacher.email);
      await win.getByLabel('Mật khẩu').fill(teacher.password);
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByLabel('Mã bản quyền').fill(lic.created[0].key);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText(/còn \d+ ngày/).first().waitFor();
      await nav('Ngân hàng câu hỏi');
      await stub([bankFile], out('x'));
      await win.getByRole('button', { name: 'Nhập JSON' }).click();
      await win.getByText(/Đã nhập 4 câu/).waitFor();
    });

    await step('Tạo lớp, dán danh sách học sinh, mã học sinh riêng, xuất CSV', async () => {
      await nav('Quản lý lớp học và học sinh');
      await win.getByRole('button', { name: 'Thêm lớp' }).click();
      await win.getByLabel('Tên lớp').fill('10A1');
      await win.getByLabel('Khối').selectOption('10');
      await win.getByLabel('Môn').selectOption('Vật lí');
      await win.getByRole('button', { name: 'Lưu' }).click();
      await win.getByRole('heading', { name: '10A1' }).waitFor();
      await win.getByRole('button', { name: 'Dán danh sách…' }).click();
      await win.getByRole('textbox', { name: 'Danh sách học sinh' }).fill('1. Nguyễn Văn An\t10A1\n2. Trần Thị Bình\n3. Lê Minh Châu');
      await win.getByRole('button', { name: 'Thêm 3 học sinh' }).click();
      await win.getByText('Đã thêm 3 học sinh.').waitFor();
      await win.getByRole('cell', { name: 'Lê Minh Châu', exact: true }).waitFor();
      teacherToken = (await http('POST', '/api/auth/login', teacher)).accessToken;
      const cls = (await http('GET', '/api/classes', null, teacherToken)).classes[0];
      students = (await http('GET', `/api/classes/${cls.id}/students`, null, teacherToken)).students;
      assert.deepEqual(students.map((s) => s.fullName), ['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Minh Châu']);
      await stub([], out('ma-hoc-sinh.csv'));
      await win.getByRole('button', { name: 'Xuất mã học sinh (CSV)' }).click();
      await win.getByText(/Đã lưu: .*ma-hoc-sinh\.csv/).waitFor();
      const csv = readFileSync(out('ma-hoc-sinh.csv'), 'utf8');
      assert.ok(csv.startsWith('\ufeff"STT","Họ và tên","Mã học sinh","Lớp"'));
      for (const s of students) assert.ok(csv.includes(`"${s.fullName}","${s.studentCode}","10A1"`));
      await win.screenshot({ path: path.join(SHOTS, '19-classes.png') });
    });

    await step('Tạo phiên theo danh sách lớp từ ngân hàng câu hỏi: hiện mã 6 số và mã QR', async () => {
      await nav('Lớp học tương tác trực tiếp');
      await win.getByRole('button', { name: 'Tạo phiên mới' }).click();
      await win.getByLabel('Tên phiên học').fill('Kiểm tra nhanh Động học');
      const bankBox = win.getByRole('region', { name: 'Ngân hàng câu hỏi' });
      for (const t of ['Trắc nghiệm nhiều lựa chọn', 'Đúng/Sai', 'Tự luận', 'Ghép đôi']) {
        await bankBox.getByLabel('Dạng').selectOption({ label: t });
        await bankBox.getByRole('checkbox').first().check();
        await bankBox.getByRole('button', { name: /Thêm 1 câu vào phiên/ }).click();
      }
      await win.getByText('Câu hỏi đã chọn (4) · tổng 3,25 điểm').waitFor();
      await win.getByRole('button', { name: 'Tạo phiên và lấy mã vào lớp' }).click();
      code = (await win.getByTestId('join-code').textContent()).trim();
      assert.match(code, /^\d{6}$/);
      assert.equal(await win.getByTestId('join-url').textContent(), `${SERVER}/join/?code=${code}`);
      await win.getByRole('img', { name: /Mã QR vào lớp/ }).waitFor();
      await win.getByText('Thời gian thực').waitFor();
    });

    await step('2 học sinh vào lớp trên điện thoại bằng link + mã học sinh; giáo viên thấy ngay', async () => {
      for (const s of students.slice(0, 2)) {
        const ctx = await browser.newContext({ ...devices['Pixel 7'] });
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        await p.goto(`${SERVER}/join/?code=${code}`);
        await p.getByText('Kiểm tra nhanh Động học').waitFor();
        await p.getByLabel('Mã học sinh (giáo viên đã phát cho em)').fill(s.studentCode.toLowerCase());
        await p.getByRole('button', { name: 'Vào lớp' }).click();
        await p.getByTestId('me').filter({ hasText: s.fullName }).waitFor();
        await p.getByText('● Trực tiếp').waitFor();
        await p.getByText('Chờ giáo viên mở câu hỏi…').waitFor();
        phones.push({ p, errors, name: s.fullName });
      }
      await win.getByTestId('joined-count').filter({ hasText: '2' }).waitFor();
      await win.getByText('2/3 đã vào · 2 đang kết nối').waitFor();
      // Sai mã học sinh: không lộ danh sách lớp
      const ctx = await browser.newContext();
      const bad = await ctx.newPage();
      await bad.goto(`${SERVER}/join/?code=${code}`);
      await bad.getByLabel('Mã học sinh (giáo viên đã phát cho em)').fill('ZZZZZZ');
      await bad.getByRole('button', { name: 'Vào lớp' }).click();
      await bad.getByText('Mã học sinh không đúng. Hãy kiểm tra lại với giáo viên.').waitFor();
      assert.ok(!(await bad.content()).includes('Lê Minh Châu'));
      await ctx.close();
    });

    const qList = () => win.getByRole('region', { name: 'Danh sách câu hỏi' });
    await step('Câu 1 trắc nghiệm: mở → học sinh nhận ngay, nộp → giáo viên thấy thời gian thực; công bố → học sinh thấy kết quả', async () => {
      await qList().getByRole('button', { name: /^C1/ }).click();
      await win.getByRole('button', { name: 'Mở câu hỏi' }).click();
      const [a, b] = phones;
      await a.p.getByText('Đơn vị của vận tốc trong hệ SI là').waitFor();
      // Trước khi công bố: trang học sinh không có đáp án/giải thích
      assert.ok(!(await a.p.content()).includes('Vận tốc = quãng đường'));
      await a.p.getByRole('button', { name: /^B/ }).click();
      await a.p.getByRole('button', { name: 'Nộp bài' }).click();
      await a.p.getByText('✓ Đã nộp').waitFor();
      await b.p.getByText('Đơn vị của vận tốc trong hệ SI là').waitFor();
      await b.p.getByRole('button', { name: /^A/ }).click();
      await b.p.getByRole('button', { name: 'Nộp bài' }).click();
      await b.p.getByText('✓ Đã nộp').waitFor();
      await win.getByTestId('answered').filter({ hasText: '2/2' }).waitFor();
      await win.getByRole('list', { name: 'Phân bố câu trả lời' }).waitFor();
      await a.p.screenshot({ path: path.join(SHOTS, '21-student-phone.png') });
      await win.getByRole('button', { name: 'Công bố đáp án' }).click();
      await a.p.getByTestId('result').getByText('Chính xác! · 0,25/0,25 điểm').waitFor();
      await b.p.getByTestId('result').getByText('Chưa chính xác · 0/0,25 điểm').waitFor();
      await a.p.getByText(/Vận tốc = quãng đường/).waitFor();
      await win.screenshot({ path: path.join(SHOTS, '20-live-control.png') });
    });

    await step('Câu 2 Đúng/Sai chấm theo thang 2025; câu 3 tự luận giáo viên chấm tay; câu 4 ghép đôi', async () => {
      const [a, b] = phones;
      await qList().getByRole('button', { name: /^C2/ }).click();
      await win.getByRole('button', { name: 'Mở câu hỏi' }).click();
      await a.p.getByText('Một vật chuyển động thẳng đều').waitFor();
      for (const [k, v] of [['a', 'Đúng'], ['b', 'Sai'], ['c', 'Đúng'], ['d', 'Sai']]) await a.p.getByRole('button', { name: `Ý ${k} ${v}` }).click();
      await a.p.getByRole('button', { name: 'Nộp bài' }).click();
      await a.p.getByText('✓ Đã nộp').waitFor();
      await b.p.getByText('Một vật chuyển động thẳng đều').waitFor();
      for (const [k, v] of [['a', 'Đúng'], ['b', 'Đúng'], ['c', 'Sai'], ['d', 'Sai']]) await b.p.getByRole('button', { name: `Ý ${k} ${v}` }).click();
      await b.p.getByRole('button', { name: 'Nộp bài' }).click();
      await b.p.getByText('✓ Đã nộp').waitFor();
      await win.getByTestId('answered').filter({ hasText: '2/2' }).waitFor();

      await qList().getByRole('button', { name: /^C3/ }).click();
      await win.getByRole('button', { name: 'Mở câu hỏi' }).click();
      await a.p.getByLabel('Bài làm').fill('Do quán tính nên người tiếp tục chuyển động về phía trước khi xe dừng.');
      await a.p.getByRole('button', { name: 'Nộp bài' }).click();
      await a.p.getByText('✓ Đã nộp').waitFor();
      await win.getByTestId('answered').filter({ hasText: '1/2' }).waitFor();
      await win.getByLabel('Điểm của Nguyễn Văn An').fill('0,75');
      await win.getByRole('button', { name: 'Lưu', exact: true }).click();
      await win.getByText('GV').waitFor();

      await qList().getByRole('button', { name: /^C4/ }).click();
      await win.getByRole('button', { name: 'Mở câu hỏi' }).click();
      await a.p.getByText('Ghép đại lượng với đơn vị.').waitFor();
      // Học sinh A ghép đúng theo nội dung hiển thị của cột phải
      const right = { 1: 'mét', 2: 'giây', 3: 'mét trên giây bình phương' };
      const shown = await a.p.locator('ol li').allTextContents();
      for (const i of [1, 2, 3]) {
        const pos = shown.findIndex((t) => t.replace(/^[A-F]\.\s*/, '').trim() === right[i]);
        assert.ok(pos >= 0, `không thấy "${right[i]}" ở cột phải`);
        await a.p.getByLabel(`Ghép mục ${i}`).selectOption(String(pos));
      }
      await a.p.getByRole('button', { name: 'Nộp bài' }).click();
      await a.p.getByText('✓ Đã nộp').waitFor();
      await win.getByTestId('answered').filter({ hasText: '1/2' }).waitFor();
      await win.getByRole('button', { name: 'Công bố đáp án' }).click();
      await a.p.getByTestId('result').getByText('Chính xác! · 1/1 điểm').waitFor();
      await b.p.getByTestId('result').getByText('Em chưa trả lời câu này').waitFor();
    });

    await step('Màn hình chiếu: mã lớn + QR + câu hỏi; thoát bằng Esc', async () => {
      await win.getByRole('button', { name: 'Chiếu lên màn hình' }).click();
      const proj = win.getByRole('dialog', { name: 'Màn hình chiếu' });
      await proj.getByText(code).waitFor();
      await proj.getByText('Ghép đại lượng với đơn vị.').waitFor();
      await win.screenshot({ path: path.join(SHOTS, '22-projector.png') });
      await win.keyboard.press('Escape');
      await proj.waitFor({ state: 'detached' });
    });

    await step('Kết thúc phiên: học sinh thấy tổng điểm; bảng điểm CSV đúng', async () => {
      await win.getByRole('button', { name: 'Kết thúc phiên' }).click();
      await win.getByRole('dialog').getByRole('button', { name: 'Kết thúc phiên' }).click();
      await win.getByText(/Phiên đã kết thúc lúc/).waitFor();
      const [a, b] = phones;
      await a.p.getByText('Phiên học đã kết thúc').waitFor();
      assert.equal((await a.p.getByTestId('summary-score').textContent()).trim(), '3 / 3,25');
      assert.equal((await b.p.getByTestId('summary-score').textContent()).trim(), '0,25 / 3,25');
      await stub([], out('bang-diem.csv'));
      await win.getByRole('button', { name: 'Bảng điểm CSV' }).click();
      await win.getByText(/Đã lưu bảng điểm: .*bang-diem\.csv/).waitFor();
      const csv = readFileSync(out('bang-diem.csv'), 'utf8');
      assert.ok(csv.startsWith('\ufeff"STT","Họ và tên","Mã HS","Câu 1 (0.25đ)","Câu 2 (1đ)","Câu 3 (1đ)","Câu 4 (1đ)","Tổng điểm","Điểm tối đa"'), csv.slice(0, 200));
      assert.ok(csv.includes(`"Nguyễn Văn An","${students[0].studentCode}","0.25","1","0.75","1","3","3.25"`), csv);
      assert.ok(csv.includes(`"Trần Thị Bình","${students[1].studentCode}","0","0.25","","","0.25","3.25"`), csv);
      for (const ph of phones) assert.deepEqual(ph.errors, [], `lỗi trên trang học sinh ${ph.name}`);
    });

    await step('Thống kê theo lớp: từng học sinh, theo mức độ nhận thức', async () => {
      await nav('Thống kê kết quả');
      await win.getByRole('combobox', { name: 'Thống kê theo lớp' }).selectOption({ label: '10A1' });
      const table = win.getByRole('table', { name: 'Kết quả từng học sinh' });
      await table.getByRole('row', { name: /Nguyễn Văn An 1\/1 4\/4 3 3\/3,25 92,3%/ }).waitFor();
      await table.getByRole('row', { name: /Trần Thị Bình 1\/1 2\/4 0 0,25\/3,25 7,7%/ }).waitFor();
      await table.getByRole('row', { name: /Lê Minh Châu 0\/1 0\/0 0 0\/0 —/ }).waitFor();
      await win.getByRole('table', { name: 'Bảng số liệu theo mức độ' }).first().waitFor();
      await win.screenshot({ path: path.join(SHOTS, '23-stats.png'), fullPage: true });
    });

    console.log('ALL PHASE 5 E2E STEPS PASSED');
    await browser.close();
    await app.close();
  } catch {
    await win.screenshot({ path: out('failure.png') }).catch(() => undefined);
    for (const [i, ph] of phones.entries()) await ph.p.screenshot({ path: out(`failure-student-${i}.png`) }).catch(() => undefined);
    console.log('failure screenshots in:', userData);
    await browser.close().catch(() => undefined);
    await app.close().catch(() => undefined);
    process.exit(1);
  }
})();
