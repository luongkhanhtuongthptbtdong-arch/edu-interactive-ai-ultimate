/**
 * E2E Giai đoạn 2 (AI) trên ứng dụng Electron thật + máy chủ thật.
 * Máy chủ phải chạy với OPENAI_BASE_URL trỏ tới tests/e2e/mock-ai-server.mjs (AI giả lập) và có AI_KEYS_ENCRYPTION_KEY.
 */
const { _electron } = require('playwright');
const { mkdtempSync, rmSync, readFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-ai-'));
const exportPath = path.join(userData, 'bank-export.json');
const steps = [];
const step = async (name, fn) => {
  try { await fn(); steps.push(`PASS ${name}`); console.log(`  ✓ ${name}`); }
  catch (e) { steps.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); console.log(`  ✗ ${name}\n    ${e.message}`); throw e; }
};
const j = (r) => r.json();
async function http(method, p, body, token) {
  return fetch(`${SERVER}${p}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(j);
}

(async () => {
  // Chuẩn bị: giáo viên có bản quyền tiêu chuẩn (trên "thiết bị" API riêng) để kích hoạt trên máy này qua UI.
  const admin = await http('POST', '/api/auth/login', ADMIN);
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 90, maxDevices: 3, note: 'E2E AI' }, admin.accessToken);
  const key = lic.created[0].key;
  const teacher = { email: `gv.ai.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  await http('POST', '/api/auth/register', { ...teacher, fullName: 'Trần Thị AI' });

  const app = await _electron.launch({ executablePath: electronBin, args: [DESKTOP, '--no-sandbox'], env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER } });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  const nav = (name) => win.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name }).click();
  const login = async (u) => {
    await win.getByLabel('Email').fill(u.email);
    await win.getByLabel('Mật khẩu').fill(u.password);
    await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  };
  // Thay hộp thoại chọn/lưu file của hệ điều hành bằng đường dẫn cố định (không tự động hóa được hộp thoại gốc).
  const stubDialogs = (openPath) => app.evaluate(({ dialog }, { openPath, exportPath }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [openPath] });
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: exportPath });
  }, { openPath, exportPath });

  try {
    await step('Chủ sở hữu: AI chưa cấu hình -> nhập & kiểm tra key, lưu (mã hóa)', async () => {
      await login(ADMIN);
      await nav(/Cài đặt AI/);
      await win.getByText('Chưa có API key').first().waitFor();
      await win.getByLabel('API key OpenAI (GPT)').fill('sk-mock-e2e-0000000000001234');
      await win.getByRole('button', { name: 'Kiểm tra key mới' }).first().click();
      await win.getByText(/Kết nối thành công .* 2 mô hình khả dụng/).waitFor();
      await win.getByRole('button', { name: 'Lưu key' }).first().click();
      await win.getByText('Đã cấu hình …1234').waitFor();
      await win.getByLabel('Mô hình OpenAI').fill('gpt-4.1-mini');
      await win.getByLabel(/Đơn giá/).fill('gpt-4.1-mini=0.40/1.60');
      await win.getByRole('button', { name: 'Lưu cấu hình' }).click();
      await win.getByText('Đã lưu cấu hình AI.').waitFor();
      await win.screenshot({ path: path.join(SHOTS, '08-ai-settings-owner.png') });
      await win.getByRole('button', { name: 'Đăng xuất' }).click();
    });

    await step('Giáo viên đăng nhập, kích hoạt, thấy AI sẵn sàng', async () => {
      await login(teacher);
      await win.getByLabel('Mã bản quyền').fill(key);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText(/còn \d+ ngày/).first().waitFor();
      await nav(/Cài đặt AI/);
      await win.getByText(/AI đã sẵn sàng/).waitFor();
    });

    await step('Soạn giáo án bằng AI với tài liệu nguồn DOCX', async () => {
      await stubDialogs(path.join(ROOT, 'tests/fixtures/sample.docx'));
      await nav(/Soạn bài giảng AI/);
      await win.getByLabel('Bài / chủ đề').fill('Phương trình bậc hai một ẩn');
      await win.getByRole('button', { name: /Chọn tệp PDF \/ DOCX/ }).click();
      await win.getByText(/sample\.docx/).waitFor();
      await win.getByRole('button', { name: 'Soạn bằng AI' }).click();
      await win.getByText('Hoạt động 2.1 (Hình thành kiến thức)', { exact: false }).waitFor({ timeout: 20000 });
      // Công thức được hiển thị bằng KaTeX
      assert.ok((await win.locator('.katex').count()) > 3, 'KaTeX phải hiển thị công thức');
      await win.getByText('Giả thiết AI đã dùng', { exact: false }).waitFor();
      await win.getByRole('button', { name: 'Lưu vào máy' }).click();
      await win.getByText('Đã lưu vào máy (dùng được khi ngoại tuyến).').waitFor();
      await win.getByRole('button', { name: /^Phương trình bậc hai một ẩn/ }).waitFor();
      await win.screenshot({ path: path.join(SHOTS, '09-lesson-plan.png') });
    });

    await step('Sinh câu hỏi bằng AI: kiểm chứng phát hiện đáp án sai, lưu câu đúng', async () => {
      await nav(/Ngân hàng câu hỏi/);
      await win.getByRole('tab', { name: 'Tạo câu hỏi bằng AI' }).click();
      await win.getByLabel('Nội dung / chủ đề').fill('Phương trình bậc hai');
      await win.getByLabel('Chương').fill('Chương 6');
      await win.getByRole('button', { name: 'Tạo câu hỏi' }).click();
      await win.getByText(/Kiểm chứng AI chọn phương án A nhưng đáp án là B/).waitFor({ timeout: 20000 });
      assert.equal(await win.getByLabel('Chọn câu 2').isChecked(), false, 'Câu lỗi phải bị bỏ chọn');
      assert.equal(await win.getByLabel('Chọn câu 1').isChecked(), true);
      await win.screenshot({ path: path.join(SHOTS, '10-question-ai.png') });
      await win.getByRole('button', { name: 'Lưu 2 câu vào ngân hàng' }).click();
      await win.getByText('2 câu hỏi').waitFor();
    });

    await step('Thêm câu hỏi thủ công (điền khuyết) có kiểm tra chỗ trống', async () => {
      await win.getByRole('button', { name: 'Thêm câu hỏi' }).click();
      await win.getByLabel('Dạng', { exact: true }).selectOption('fill_blank');
      await win.getByLabel(/Đề bài/).fill('Nghiệm của $x^2=4$ là ___ và ___');
      await win.getByLabel('Chỗ trống 1').fill('2');
      await win.getByRole('button', { name: 'Lưu câu hỏi' }).click();
      await win.getByText('Số chỗ trống (2) khác số đáp án (1)').waitFor();
      await win.getByRole('button', { name: 'Thêm chỗ trống' }).click();
      await win.getByLabel('Chỗ trống 2').fill('-2');
      await win.getByRole('button', { name: 'Lưu câu hỏi' }).click();
      await win.getByText('3 câu hỏi').waitFor();
    });

    await step('Lọc, xuất JSON, xóa, nhập lại', async () => {
      await win.getByLabel('Lọc dạng').selectOption('fill_blank');
      await win.getByText('1 câu hỏi').waitFor();
      await win.getByLabel('Lọc dạng').selectOption('');
      await win.getByText('3 câu hỏi').waitFor();
      await win.getByRole('button', { name: 'Xuất JSON' }).click();
      await win.getByText(/Đã xuất 3 câu hỏi/).waitFor();
      const data = JSON.parse(readFileSync(exportPath, 'utf8'));
      assert.equal(data.format, 'edu-interactive.question-bank');
      assert.equal(data.items.length, 3);
      for (const n of [1, 2, 3]) await win.getByLabel(`Chọn câu ${n}`).check();
      win.once('dialog', (d) => d.accept());
      await win.getByRole('button', { name: /Xóa đã chọn \(3\)/ }).click();
      await win.getByText('Chưa có câu hỏi phù hợp.').waitFor();
      await stubDialogs(exportPath);
      await win.getByRole('button', { name: 'Nhập JSON' }).click();
      await win.getByText('Đã nhập 3 câu hỏi.').waitFor();
      await win.screenshot({ path: path.join(SHOTS, '11-question-bank.png') });
    });

    await step('Nhật ký sử dụng AI ghi nhận chi phí (chủ sở hữu)', async () => {
      const a = await http('POST', '/api/auth/login', ADMIN);
      const u = await http('GET', '/api/admin/ai/usage', undefined, a.accessToken);
      assert.ok(u.byUser.some((x) => x.email === teacher.email && x.requests >= 2), 'phải có lượt của giáo viên');
      assert.ok(u.monthCostUsd > 0);
    });
  } finally {
    await app.close().catch(() => undefined);
    if (existsSync(userData)) rmSync(userData, { recursive: true, force: true });
    console.log('\n' + steps.join('\n'));
  }
})().catch(() => process.exit(1));
