/**
 * E2E "Lớp học trên máy này" (không có máy chủ riêng): ứng dụng Electron thật + máy chủ nhúng (PGlite) + điện thoại
 * học sinh (Chromium giả lập Pixel 7) vào lớp qua ĐỊA CHỈ MẠNG của máy (không phải localhost).
 *
 * Luồng giống thực tế:
 *  1. Lần đầu mở: chọn "Dùng trên máy này" -> màn hình kích hoạt hiện Mã máy.
 *  2. Chủ sở hữu (cùng máy, để kiểm thử) tạo khóa chủ sở hữu có mật khẩu, lưu khóa công khai, cấp mã cho Mã máy.
 *     Bản cài hiện tại CHƯA tin khóa mới => mã bị từ chối (đúng thiết kế).
 *  3. Mô phỏng bản build lại có nhúng khóa công khai của chủ sở hữu (EDU_EXTRA_PUBLIC_KEYS_FILE, chỉ hiệu lực khi chạy
 *     từ mã nguồn) -> dán mã -> kích hoạt -> máy chủ lớp học tự khởi động, tự đăng nhập.
 *  4. Tạo phiên Tự do, QR/link là http://<IP mạng>:<cổng>/join; 3 điện thoại vào lớp, trả lời, giáo viên thấy thời gian thực.
 *  5. Từ điện thoại: gọi API giáo viên bị chặn (403). Mở lại ứng dụng: dữ liệu phiên vẫn còn.
 */
const { _electron, chromium, devices } = require('playwright');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir, networkInterfaces } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-local-'));
const out = (f) => path.join(userData, f);
const PORT = String(18000 + Math.floor(Math.random() * 1000));
const LAN = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
if (!LAN) throw new Error('Máy kiểm thử cần ít nhất một địa chỉ IPv4 không phải loopback.');
const OWNER_PASS = 'Mat khau chu so huu 2026';

const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n    ${e.message}`);
    throw e;
  }
};

const env = (extra = {}) => {
  const e = { ...process.env, EDU_USER_DATA_DIR: userData, EDU_LOCAL_PORT: PORT, ...extra };
  delete e.EDU_SERVER_URL;
  delete e.EDU_DEFAULT_SERVER_URL;
  return e;
};
async function launch(extra) {
  const app = await _electron.launch({ executablePath: electronBin, args: [DESKTOP, '--no-sandbox'], env: env(extra) });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1500, height: 940 }).catch(() => undefined);
  const stub = (openPaths, savePath) =>
    app.evaluate(
      ({ dialog }, { openPaths, savePath }) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: openPaths });
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath });
      },
      { openPaths, savePath },
    );
  return { app, win, stub, nav: (name) => win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name }).click() };
}

(async () => {
  let a = await launch();
  // Điện thoại thật nối thẳng tới laptop: bỏ proxy HTTP(S) của môi trường kiểm thử (nếu có) cho trình duyệt giả lập.
  const noProxyEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k)));
  const browser = await chromium.launch({ args: ['--no-proxy-server'], env: noProxyEnv });
  let machine = '';
  let code = '';
  let joinUrl = '';
  try {
    await step('Lần đầu mở: chọn "Dùng trên máy này", thấy Mã máy', async () => {
      await a.win.getByTestId('mode-local').waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '30-local-mode-choice.png') });
      await a.win.getByLabel('Tên hiển thị của thầy/cô').fill('Cô Nguyễn Lan');
      await a.win.getByRole('button', { name: 'Dùng trên máy này' }).click();
      machine = (await a.win.getByTestId('machine-code').textContent()).trim();
      assert.match(machine, /^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
      await a.win.screenshot({ path: path.join(SHOTS, '31-local-activation.png') });
    });

    await step('Chủ sở hữu tạo khóa (có mật khẩu), lưu khóa công khai, cấp mã cho Mã máy', async () => {
      await a.win.getByRole('button', { name: /Tôi là chủ sở hữu/ }).click();
      await a.stub([], out('khoa-chu-so-huu.json'));
      await a.win.getByLabel('Mật khẩu khóa mới', { exact: true }).fill(OWNER_PASS);
      await a.win.getByLabel('Nhập lại mật khẩu khóa mới').fill(OWNER_PASS);
      await a.win.getByRole('button', { name: 'Tạo khóa mới' }).click();
      await a.win.getByText(/Đã tạo và lưu khóa tại/).waitFor();
      const keyFile = readFileSync(out('khoa-chu-so-huu.json'), 'utf8');
      assert.ok(!/PRIVATE KEY/.test(keyFile), 'tệp khóa không được chứa khóa riêng dạng rõ');
      await a.win.getByText('Bản cài này CHƯA chứa khóa công khai').waitFor();
      await a.stub([], out('owner-public.pem'));
      await a.win.getByRole('button', { name: 'Lưu khóa công khai (.pem)' }).click();
      await a.win.getByText(/Đã lưu khóa công khai/).waitFor();
      assert.match(readFileSync(out('owner-public.pem'), 'utf8'), /BEGIN PUBLIC KEY/);
      await a.win.getByLabel('Mã máy (giáo viên gửi)').fill(machine.toLowerCase().replace(/-/g, ' '));
      await a.win.getByLabel('Tên giáo viên / trường (để tự đối chiếu)').fill('Cô Lan - THPT Thử nghiệm');
      await a.win.getByRole('button', { name: 'Tiêu chuẩn 1 năm' }).click();
      await a.win.getByRole('button', { name: 'Tạo mã kích hoạt' }).click();
      code = await a.win.getByLabel('Mã kích hoạt vừa tạo').inputValue();
      assert.ok(code.startsWith('EDU1.'));
      await a.win.getByRole('cell', { name: 'Cô Lan - THPT Thử nghiệm' }).waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '32-owner-issue-code.png') });
    });

    await step('Bản cài chưa nhúng khóa của chủ sở hữu => từ chối mã (không tự cấp được)', async () => {
      await a.win.getByRole('button', { name: '← Quay lại' }).click();
      await a.win.getByLabel('Mã kích hoạt (bắt đầu bằng EDU1.)').fill(code);
      await a.win.getByRole('button', { name: 'Kích hoạt' }).click();
      await a.win.getByText('Mã không do chủ sở hữu của bản cài đặt này ký (khóa không được tin cậy).').waitFor();
      await a.app.close();
    });

    a = await launch({ EDU_EXTRA_PUBLIC_KEYS_FILE: out('owner-public.pem') });
    await step('Bản có khóa công khai của chủ sở hữu: mã sai/bị sửa bị từ chối; mã đúng (dán kèm xuống dòng) kích hoạt được', async () => {
      const box = a.win.getByLabel('Mã kích hoạt (bắt đầu bằng EDU1.)');
      const tampered = code.slice(0, 30) + (code[30] === 'A' ? 'B' : 'A') + code.slice(31);
      await box.fill(tampered);
      await a.win.getByRole('button', { name: 'Kích hoạt' }).click();
      await a.win.getByText(/Mã kích hoạt (không hợp lệ|bị hỏng)/).waitFor();
      await box.fill(code.slice(0, 120) + '\n' + code.slice(120));
      await a.win.getByRole('button', { name: 'Kích hoạt' }).click();
      await a.win.getByText('Lớp học trên máy này').waitFor({ timeout: 60_000 });
      await a.win.getByText('Cô Nguyễn Lan').first().waitFor();
      await a.win.getByText(/còn (364|365) ngày/).first().waitFor();
    });

    await step('Tạo phiên Tự do: link QR là địa chỉ mạng của laptop', async () => {
      // Máy kiểm thử không có Wi-Fi "nhà": chọn card mạng thật của máy (giáo viên làm việc này bằng ô "Mạng dùng cho QR").
      await a.win.evaluate((ip) => window.edu.localClass.setAddress(ip), LAN);
      await a.nav('Ngân hàng câu hỏi');
      const bankFile = out('ngan-hang.json');
      const item = (question) => ({ subject: 'Toán', grade: 10, chapter: 'Mệnh đề', lesson: '', tags: 'e2e-local', question });
      writeFileSync(bankFile, JSON.stringify({ format: 'edu-interactive.question-bank', version: 1, items: [
        item({ type: 'mcq', level: 'nhan_biet', stem: 'Số nào là số nguyên tố?', options: ['1', '2', '4', '9'], answerIndex: 1, explanation: '2 chỉ có hai ước là 1 và 2.' }),
      ] }));
      await a.stub([bankFile], out('x'));
      await a.win.getByRole('button', { name: 'Nhập JSON' }).click();
      await a.win.getByText(/Đã nhập 1 câu/).waitFor();
      await a.nav('Lớp học tương tác trực tiếp');
      await a.win.getByRole('button', { name: 'Tạo phiên mới' }).click();
      await a.win.getByLabel('Tên phiên học').fill('Khởi động tiết Toán');
      await a.win.getByRole('radio', { name: /Tự do/ }).check();
      const bankBox = a.win.getByRole('region', { name: 'Ngân hàng câu hỏi' });
      await bankBox.getByRole('checkbox').first().check();
      await bankBox.getByRole('button', { name: /Thêm 1 câu vào phiên/ }).click();
      await a.win.getByRole('button', { name: 'Tạo phiên và lấy mã vào lớp' }).click();
      const joinCode = (await a.win.getByTestId('join-code').textContent()).trim();
      joinUrl = (await a.win.getByTestId('join-url').textContent()).trim();
      assert.equal(joinUrl, `http://${LAN}:${PORT}/join/?code=${joinCode}`);
      await a.win.getByRole('img', { name: /Mã QR vào lớp/ }).waitFor();
      await a.win.getByTestId('local-class-panel').waitFor();
      await a.win.getByText('Thời gian thực').waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '33-local-live-qr.png') });
    });

    const phones = [];
    await step('3 điện thoại cùng mạng mở link QR, nhập tên, vào lớp; giáo viên thấy ngay', async () => {
      for (const name of ['Minh', 'Hà', 'Khoa']) {
        const ctx = await browser.newContext({ ...devices['Pixel 7'] });
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        if (process.env.E2E_DEBUG) p.on('console', (m) => console.log('[phone]', m.type(), m.text()));
        if (process.env.E2E_DEBUG) p.on('websocket', (ws) => { console.log('[ws]', ws.url()); ws.on('close', () => console.log('[ws] closed')); ws.on('socketerror', (e) => console.log('[ws] err', e)); });
        await p.goto(joinUrl);
        await p.getByText('Khởi động tiết Toán').waitFor();
        await p.getByLabel('Họ và tên của em').fill(name);
        await p.getByRole('button', { name: 'Vào lớp' }).click();
        await p.getByText('● Trực tiếp').waitFor();
        phones.push({ p, errors, name });
      }
      await a.win.getByTestId('joined-count').filter({ hasText: '3' }).waitFor();
    });

    await step('Mở câu hỏi -> điện thoại nhận ngay -> nộp -> giáo viên thấy 3/3 -> công bố đáp án', async () => {
      await a.win.getByRole('region', { name: 'Danh sách câu hỏi' }).getByRole('button', { name: /^C1/ }).click();
      await a.win.getByRole('button', { name: 'Mở câu hỏi' }).click();
      for (const [i, ph] of phones.entries()) {
        await ph.p.getByText('Số nào là số nguyên tố?').waitFor();
        assert.ok(!(await ph.p.content()).includes('hai ước'), 'không lộ đáp án trước khi công bố');
        await ph.p.getByRole('button', { name: i < 2 ? /^B/ : /^C/ }).click();
        await ph.p.getByRole('button', { name: 'Nộp bài' }).click();
        await ph.p.getByText('✓ Đã nộp').waitFor();
      }
      await a.win.getByTestId('answered').filter({ hasText: '3/3' }).waitFor();
      await a.win.getByRole('button', { name: 'Công bố đáp án' }).click();
      await phones[0].p.getByTestId('result').getByText(/Chính xác!/).waitFor();
      await phones[2].p.getByTestId('result').getByText(/Chưa chính xác/).waitFor();
      await phones[0].p.screenshot({ path: path.join(SHOTS, '34-local-student-phone.png') });
      for (const ph of phones) assert.deepEqual(ph.errors, [], `lỗi trang của ${ph.name}`);
    });

    await step('Từ điện thoại (mạng LAN) không gọi được API của giáo viên', async () => {
      const base = new URL(joinUrl).origin;
      const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'giaovien@may-nay.local', password: 'doan-bua-123456' }) });
      assert.equal(r.status, 403);
      assert.equal((await r.json()).error.code, 'teacher_only');
      assert.equal((await fetch(`${base}/api/classes`)).status, 403);
      assert.equal((await fetch(`${base}/api/health`)).status, 200);
    });

    await step('Đóng và mở lại ứng dụng: tự khởi động lớp học, phiên và bài làm vẫn còn', async () => {
      await a.app.close();
      a = await launch({ EDU_EXTRA_PUBLIC_KEYS_FILE: out('owner-public.pem') });
      await a.win.getByText('Lớp học trên máy này').waitFor({ timeout: 60_000 });
      await a.nav('Lớp học tương tác trực tiếp');
      await a.win.getByText('Khởi động tiết Toán').first().waitFor();
      const r = await fetch(`http://127.0.0.1:${PORT}/api/health`);
      assert.equal(r.status, 200);
    });

    await step('Chủ sở hữu mở lại khóa: sai mật khẩu bị từ chối, đúng mật khẩu thì được và thấy nhật ký', async () => {
      await a.nav('Quản lý bản quyền');
      await a.win.getByRole('link', { name: 'Chủ sở hữu: cấp mã kích hoạt' }).click();
      await a.stub([out('khoa-chu-so-huu.json')], out('x'));
      await a.win.getByLabel('Mật khẩu khóa', { exact: true }).fill('mat khau sai 123');
      await a.win.getByRole('button', { name: 'Chọn tệp khóa và mở' }).click();
      await a.win.getByText(/Sai mật khẩu khóa chủ sở hữu/).waitFor();
      await a.win.getByLabel('Mật khẩu khóa', { exact: true }).fill(OWNER_PASS);
      await a.win.getByRole('button', { name: 'Chọn tệp khóa và mở' }).click();
      await a.win.getByText('Bản cài này chấp nhận khóa').waitFor();
      await a.win.getByRole('cell', { name: 'Cô Lan - THPT Thử nghiệm' }).waitFor();
    });
    console.log('E2E lớp học trên máy này: TẤT CẢ ĐẠT');
  } finally {
    await browser.close().catch(() => undefined);
    await a.app.close().catch(() => undefined);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
