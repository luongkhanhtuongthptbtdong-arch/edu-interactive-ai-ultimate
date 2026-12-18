/**
 * Kiểm thử E2E ứng dụng Desktop thật (Electron) với máy chủ thật.
 * Yêu cầu: máy chủ đang chạy tại EDU_SERVER_URL, Super Admin đã tạo (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD),
 * đã build desktop (pnpm --filter @edu/desktop build). Trên Linux không màn hình: chạy qua xvfb-run.
 *   node tests/e2e/desktop.e2e.cjs
 */
const { _electron } = require('playwright');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = process.env.E2E_SCREENSHOTS ?? path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-'));

const steps = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    steps.push(`PASS ${name} (${Date.now() - t}ms)`);
    console.log(`  ✓ ${name}`);
  } catch (e) {
    steps.push(`FAIL ${name}: ${e.message}`);
    console.log(`  ✗ ${name}\n    ${e.message}`);
    throw e;
  }
};

async function launch() {
  const app = await _electron.launch({
    executablePath: electronBin,
    args: [DESKTOP, '--no-sandbox'],
    env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER },
  });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1360, height: 860 }).catch(() => undefined);
  await win.waitForLoadState('domcontentloaded');
  return { app, win };
}

async function apiAdmin(method, p, body) {
  const login = await fetch(`${SERVER}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ADMIN) }).then((r) => r.json());
  const r = await fetch(`${SERVER}${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${login.accessToken}` }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}

(async () => {
  const teacherEmail = `gv.e2e.${Date.now()}@edu.local`;
  let trialKey;
  let standardKey;
  let activeKey;
  let { app, win } = await launch();
  try {
    await step('Desktop mở được, hiện màn hình đăng nhập', async () => {
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).waitFor({ timeout: 15000 });
      await win.screenshot({ path: path.join(SHOTS, '01-login.png') });
    });

    await step('Sai mật khẩu hiển thị lỗi', async () => {
      await win.getByLabel('Email').fill(ADMIN.email);
      await win.getByLabel('Mật khẩu').fill('WrongPassword1');
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByText('Email hoặc mật khẩu không đúng.').waitFor({ timeout: 10000 });
    });

    await step('Super Admin đăng nhập, vào trang quản trị', async () => {
      await win.getByLabel('Mật khẩu').fill(ADMIN.password);
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByText('Chủ sở hữu (Super Admin)').waitFor({ timeout: 10000 });
      await win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name: /Quản lý bản quyền/ }).click();
      await win.getByRole('tab', { name: 'Mã bản quyền' }).waitFor();
    });

    await step('Super Admin tạo mã dùng thử 7 ngày qua giao diện', async () => {
      await win.getByRole('button', { name: 'Tạo mã bản quyền' }).click();
      await win.getByLabel('Gói', { exact: true }).selectOption('trial');
      await win.getByLabel(/Ghi chú/).fill('E2E trial');
      await win.getByRole('button', { name: 'Tạo mã', exact: true }).click();
      const ta = win.getByLabel('Danh sách mã');
      await ta.waitFor();
      trialKey = (await ta.inputValue()).trim();
      assert.match(trialKey, /^EDU-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
      await win.screenshot({ path: path.join(SHOTS, '02-admin-created-key.png') });
      await win.getByRole('button', { name: 'Xong' }).click();
      await win.getByText('E2E trial').first().waitFor();
      // Mã tiêu chuẩn 30 ngày, 2 thiết bị (dùng khi máy này đã hết lượt dùng thử)
      await win.getByRole('button', { name: 'Tạo mã bản quyền' }).click();
      await win.getByLabel('Gói', { exact: true }).selectOption('standard');
      await win.getByLabel(/Thời hạn/).fill('30');
      await win.getByLabel('Số thiết bị tối đa').fill('2');
      await win.getByLabel(/Ghi chú/).fill('E2E standard');
      await win.getByRole('button', { name: 'Tạo mã', exact: true }).click();
      standardKey = (await win.getByLabel('Danh sách mã').inputValue()).trim();
      await win.getByRole('button', { name: 'Xong' }).click();
      await win.getByText('E2E standard').first().waitFor();
      await win.screenshot({ path: path.join(SHOTS, '03-admin-licenses.png') });
    });

    await step('Các tab quản trị tải được dữ liệu', async () => {
      for (const tab of ['Người dùng', 'Nhật ký', 'Phiên bản phần mềm', 'Trạng thái máy chủ']) {
        await win.getByRole('tab', { name: tab }).click();
        if (tab === 'Trạng thái máy chủ') await win.getByText('Độ trễ CSDL').waitFor();
        if (tab === 'Nhật ký') await win.getByText('license.create').first().waitFor();
        if (tab === 'Người dùng') await win.getByText(ADMIN.email).first().waitFor();
      }
      await win.screenshot({ path: path.join(SHOTS, '04-admin-status.png') });
      await win.getByRole('button', { name: 'Đăng xuất' }).click();
    });

    await step('Giáo viên đăng ký tài khoản -> màn hình kích hoạt', async () => {
      await win.getByRole('tab', { name: 'Tạo tài khoản giáo viên' }).click();
      await win.getByLabel('Họ và tên').fill('Nguyễn Văn E2E');
      await win.getByLabel('Email').fill(teacherEmail);
      await win.getByLabel('Mật khẩu', { exact: true }).fill('GiaoVien2026');
      await win.getByLabel('Nhập lại mật khẩu').fill('GiaoVien2026');
      await win.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
      await win.getByRole('heading', { name: 'Kích hoạt bản quyền' }).waitFor({ timeout: 10000 });
    });

    await step('Mã sai bị từ chối', async () => {
      await win.getByLabel('Mã bản quyền').fill('EDU-00000-00000-00000-00000');
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText('Mã bản quyền không tồn tại.').waitFor();
    });

    await step('Kích hoạt mã dùng thử (7 ngày) hoặc bị chặn nếu máy đã dùng thử', async () => {
      await win.getByLabel('Mã bản quyền').fill(trialKey);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      const ok = win.getByText('còn 7 ngày').first();
      const used = win.getByText('Thiết bị này đã sử dụng bản dùng thử trước đây.');
      await Promise.race([ok.waitFor({ timeout: 10000 }), used.waitFor({ timeout: 10000 })]);
      if (await used.isVisible()) {
        console.log('    (máy này đã dùng thử trước đó -> kiểm tra chặn dùng thử lần 2: OK; dùng mã tiêu chuẩn)');
        await win.getByLabel('Mã bản quyền').fill(standardKey);
        await win.getByRole('button', { name: 'Kích hoạt' }).click();
        await win.getByText('còn 30 ngày').first().waitFor({ timeout: 10000 });
        activeKey = standardKey;
      } else {
        await win.getByText('Dùng thử').first().waitFor();
        activeKey = trialKey;
      }
      await win.screenshot({ path: path.join(SHOTS, '05-teacher-home.png') });
    });

    await step('Đủ 14 phân hệ, không còn phân hệ đánh dấu "chưa triển khai"', async () => {
      const navEl = win.getByRole('navigation', { name: 'Phân hệ' });
      assert.equal(await navEl.getByRole('link').count(), 14);
      assert.equal(await navEl.getByText(/^GĐ\d$/).count(), 0);
      await navEl.getByRole('link', { name: /Xuất bài giảng eLearning/ }).click();
      await win.getByRole('heading', { name: 'Xuất bài giảng eLearning (SCORM)' }).waitFor();
    });

    await step('Chuyển giao diện tối', async () => {
      await win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name: /Quản lý bản quyền/ }).click();
      await win.getByRole('button', { name: 'Đổi giao diện sáng/tối' }).click();
      assert.equal(await win.evaluate(() => document.documentElement.classList.contains('dark')), true);
      await win.getByText('Mã bản quyền của tài khoản').waitFor();
      await win.getByText(`…${activeKey.slice(-5)}`).waitFor();
      await win.screenshot({ path: path.join(SHOTS, '06-teacher-license-dark.png') });
    });
    await app.close();

    await step('Mở lại ứng dụng: giữ trạng thái đã kích hoạt (lease lưu SQLite cục bộ)', async () => {
      ({ app, win } = await launch());
      await win.getByText(/còn \d+ ngày/).first().waitFor({ timeout: 15000 });
    });

    await step('Chủ sở hữu thu hồi mã -> ứng dụng khóa khi xác thực lại', async () => {
      const list = await apiAdmin('GET', `/api/admin/licenses?q=${encodeURIComponent(teacherEmail)}`);
      const id = list.items[0].id;
      await apiAdmin('POST', `/api/admin/licenses/${id}/status`, { status: 'revoked', reason: 'E2E' });
      await win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name: /Quản lý bản quyền/ }).click();
      await win.getByRole('button', { name: 'Xác thực lại' }).click();
      const relogin = win.getByRole('button', { name: 'Đăng nhập lại' });
      await win.waitForTimeout(500);
      if (await relogin.isVisible()) {
        // Hệ điều hành không có kho khóa (Linux headless): refresh token không được lưu qua lần mở lại.
        console.log('    (không có safeStorage -> đăng nhập lại để xác thực)');
        await relogin.click();
        await win.getByLabel('Email').fill(teacherEmail);
        await win.getByLabel('Mật khẩu').fill('GiaoVien2026');
        await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      }
      await win.getByText('Mã bản quyền đã bị thu hồi.').waitFor({ timeout: 10000 });
      await win.screenshot({ path: path.join(SHOTS, '07-revoked.png') });
    });
  } finally {
    await app.close().catch(() => undefined);
    rmSync(userData, { recursive: true, force: true });
    console.log('\n' + steps.join('\n'));
  }
})().catch(() => process.exit(1));
