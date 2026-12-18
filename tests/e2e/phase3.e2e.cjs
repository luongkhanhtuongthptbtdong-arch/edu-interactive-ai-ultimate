/**
 * E2E Giai đoạn 3 (thư viện học liệu, OCR ngoại tuyến, ảnh → bài toán, công cụ Toán) trên ứng dụng Electron thật + máy chủ thật.
 * Máy chủ chạy với OPENAI_BASE_URL trỏ tới tests/e2e/mock-ai-server.mjs (AI giả lập, CHỈ dùng kiểm thử) và có AI_KEYS_ENCRYPTION_KEY.
 */
const { _electron } = require('playwright');
const { mkdtempSync, readFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const FX = (f) => path.join(ROOT, 'tests/fixtures', f);
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SERVER = process.env.EDU_SERVER_URL ?? 'http://localhost:8787';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-p3-'));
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

(async () => {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  // Điều kiện: AI đã có key (máy giả lập chấp nhận mọi key dạng sk-*).
  await http('PUT', '/api/admin/ai/keys/openai', { apiKey: 'sk-mock-e2e-0000000000001234' }, admin.accessToken);
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 90, maxDevices: 3, note: 'E2E P3' }, admin.accessToken);
  const teacher = { email: `gv.p3.${Date.now()}@edu.local`, password: 'GiaoVien2026' };
  await http('POST', '/api/auth/register', { ...teacher, fullName: 'Lê Văn Học Liệu' });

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
    await step('Giáo viên đăng nhập và kích hoạt', async () => {
      await win.getByLabel('Email').fill(teacher.email);
      await win.getByLabel('Mật khẩu').fill(teacher.password);
      await win.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await win.getByLabel('Mã bản quyền').fill(lic.created[0].key);
      await win.getByRole('button', { name: 'Kích hoạt' }).click();
      await win.getByText(/còn \d+ ngày/).first().waitFor();
    });

    await step('Thư viện: thêm nhiều tệp, chặn trùng, tìm không dấu theo nội dung', async () => {
      await nav('Thư viện học liệu');
      await win.getByText('Thư viện trống').waitFor();
      await stub([FX('sample.docx'), FX('sample.pptx'), FX('problem.png'), FX('sample.docx')], out('x'));
      await win.getByRole('button', { name: 'Thêm học liệu' }).click();
      await win.getByText(/Đã thêm 3 học liệu\. Bỏ qua 1: sample\.docx \(Đã có trong thư viện/).waitFor();
      assert.equal(await win.getByTestId('library-item').count(), 3);
      await win.getByLabel('Tìm kiếm học liệu').fill('phuong trinh bac hai');
      await win.getByText(/Δ = b² − 4ac|Phương trình bậc hai/).first().waitFor();
      await win.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 1);
      assert.ok(await win.getByText('sample.pptx').isVisible());
      await win.getByLabel('Tìm kiếm học liệu').fill('');
      await win.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 3);
      // sửa thông tin ảnh
      await win.getByRole('button', { name: 'Sửa problem' }).click();
      const md = win.getByRole('dialog', { name: 'Thông tin học liệu' });
      await md.getByLabel('Tiêu đề').fill('Đề Pythagore');
      await md.getByLabel('Môn').selectOption('Toán');
      await md.getByLabel('Lớp').selectOption('8');
      await md.getByLabel(/Thẻ/).fill('pythagore, hình học');
      await md.getByRole('button', { name: 'Lưu', exact: true }).click();
      await win.getByText('Đã lưu thông tin học liệu.').waitFor();
      await win.getByLabel('Tìm kiếm học liệu').fill('hinh hoc');
      await win.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 1);
      await win.getByText('Đề Pythagore').waitFor();
      await win.getByLabel('Tìm kiếm học liệu').fill('');
      await win.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 3);
      await win.screenshot({ path: path.join(SHOTS, '12-library.png') });
    });

    await step('Quét ảnh từ thư viện: OCR ngoại tuyến tiếng Việt, lưu chữ vào thư viện', async () => {
      await win.getByRole('button', { name: 'Quét' }).click();
      await win.getByAltText('Ảnh đang quét').waitFor();
      await win.getByRole('button', { name: 'Nhận dạng chữ' }).click();
      const ta = win.getByLabel('Văn bản nhận dạng');
      await ta.waitFor({ timeout: 60_000 });
      const text = await ta.inputValue();
      assert.match(text, /Cho tam giác ABC vuông tại A/);
      assert.match(text, /AB = 6 cm và AC = 8 cm/);
      await win.getByText(/Độ tin cậy \d+%/).waitFor();
      await win.getByRole('button', { name: 'Lưu vào thư viện' }).click();
      await win.getByText(/Đã lưu ảnh và văn bản vào thư viện/).waitFor();
    });

    await step('Đọc đề bằng AI: tách dữ kiện quan sát/suy luận, phát hiện số liệu không có trong ảnh', async () => {
      await win.getByRole('button', { name: 'Đọc đề bằng AI' }).click();
      const result = win.getByTestId('image-problem-result');
      await result.waitFor({ timeout: 30_000 });
      await win.getByText(/Đề chuẩn hóa có số liệu không thấy trong ảnh: 37/).waitFor();
      await result.getByText('Chữ đề').first().waitFor();
      await result.getByText(/cạnh huyền/).waitFor();
      assert.equal(await result.getByText('Lời giải (AI — giáo viên cần kiểm tra)').count(), 0, 'chế độ chỉ chép đề không được có lời giải');
      await win.getByText('problem.png · 1400×360px · trong thư viện').waitFor();
      await result.scrollIntoViewIfNeeded();
      await win.screenshot({ path: path.join(SHOTS, '13-scan-ai.png') });
      // chế độ giải
      await win.getByLabel('Nhiệm vụ').selectOption('solve');
      await win.getByRole('button', { name: 'Đọc đề bằng AI' }).click();
      await result.getByText('Lời giải (AI — giáo viên cần kiểm tra)').waitFor({ timeout: 30_000 });
    });

    await step('Đưa đề từ ảnh vào ngân hàng câu hỏi (giáo viên sửa số liệu bịa trước khi lưu)', async () => {
      await win.getByRole('button', { name: 'Đưa vào ngân hàng câu hỏi' }).click();
      const dlg = win.getByRole('dialog', { name: 'Đưa vào ngân hàng câu hỏi' });
      const stem = dlg.getByLabel(/Đề bài/);
      await stem.fill((await stem.inputValue()).replace(' và $\\widehat{B} = 37^\\circ$', ''));
      await dlg.getByRole('button', { name: /Lưu/ }).click();
      await win.getByText('Đã lưu câu hỏi vào ngân hàng (nguồn: ảnh).').waitFor();
      await nav('Ngân hàng câu hỏi');
      await win.getByText(/nguồn: photo/).first().waitFor();
    });

    await step('Thư viện: tìm thấy ảnh theo chữ đã OCR', async () => {
      await nav('Thư viện học liệu');
      await win.getByLabel('Tìm kiếm học liệu').fill('vuong tai A');
      await win.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 1);
      await win.getByText('Đề Pythagore').waitFor();
      await win.getByText('Đã OCR').waitFor();
    });

    await step('Soạn bài AI dùng tài liệu nguồn từ thư viện', async () => {
      await nav('Soạn bài giảng AI');
      await win.getByRole('button', { name: 'Từ thư viện học liệu' }).click();
      await win.getByRole('dialog', { name: 'Chọn tài liệu nguồn từ thư viện' }).getByRole('button', { name: /sample.*sample\.docx/ }).click();
      await win.getByText(/sample\.docx · \d+ ký tự/).waitFor();
    });

    await step('Công cụ Toán: soạn công thức, chuyển biểu thức → LaTeX', async () => {
      await nav('Công cụ Toán học');
      await win.getByTestId('formula-preview').locator('.katex').first().waitFor();
      await win.getByLabel(/Hoặc gõ biểu thức/).fill('(x^2 - 1)/(2x + 3)');
      await win.getByRole('button', { name: 'Dùng' }).click();
      assert.equal(await win.getByLabel('Mã LaTeX').inputValue(), '\\frac{x^{2} - 1}{2x + 3}');
      await win.getByLabel('Mã LaTeX').fill('\\frac{1}{');
      await win.getByText(/Lỗi công thức/).waitFor();
    });

    await step('Đồ thị: cực trị, nghiệm, giao điểm, xuất PNG/SVG', async () => {
      await win.getByRole('tab', { name: 'Đồ thị hàm số' }).click();
      const an = win.getByTestId('graph-analysis');
      await an.getByText('Cực trị: CĐ (-1; 2); CT (1; -2)').waitFor();
      await an.getByText('Nghiệm (y = 0): x ≈ -1,732051; x ≈ 0; x ≈ 1,732051').waitFor();
      await win.getByLabel('Hàm số 2').fill('x');
      await an.getByText('Giao điểm (1) và (2): (-2; -2); (0; 0); (2; 2)').waitFor();
      await win.getByTestId('curve-1').waitFor();
      await win.getByLabel('Hàm số 1').fill('1/(x-1)');
      await win.getByLabel('Hàm số 2').fill('');
      await an.getByText(/Nghiệm \(y = 0\): không có trong khoảng/).first().waitFor();
      const d = await win.getByTestId('curve-0').getAttribute('d');
      assert.ok((d.match(/M/g) ?? []).length >= 2, 'đồ thị phải ngắt tại tiệm cận x = 1');
      await win.getByLabel('Hàm số 1').fill('sin(x');
      await win.getByText(/Thiếu "\)"/).waitFor();
      await win.getByLabel('Hàm số 1').fill('x^3 - 3x');
      await win.getByLabel('Hàm số 2').fill('2sin(x)');
      await stub([], out('graph.png'));
      await win.getByRole('button', { name: 'PNG' }).click();
      await win.getByText(/Đã lưu .*graph\.png/).waitFor();
      const png = readFileSync(out('graph.png'));
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      assert.ok(png.length > 10_000);
      await stub([], out('graph.svg'));
      await win.getByRole('button', { name: 'SVG' }).click();
      await win.getByText(/Đã lưu .*graph\.svg/).waitFor();
      assert.match(readFileSync(out('graph.svg'), 'utf8'), /<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      await win.screenshot({ path: path.join(SHOTS, '14-math-graph.png') });
    });

    await step('Giải phương trình chính xác: bậc hai có căn, hệ 3 ẩn', async () => {
      await win.getByRole('tab', { name: 'Giải phương trình' }).click();
      const r = win.getByTestId('solve-result');
      await r.getByText('Phương trình có hai nghiệm phân biệt').waitFor();
      await win.getByLabel('b', { exact: true }).fill('-2');
      await win.getByLabel('c', { exact: true }).fill('-1');
      await r.getByText(/Giá trị gần đúng: ≈ -0,414214;\s+≈ 2,414214/).waitFor();
      await win.getByLabel('c', { exact: true }).fill('abc');
      await r.getByText(/Hệ số c không hợp lệ/).waitFor();
      await win.getByLabel('Loại phương trình').selectOption('system');
      await win.getByLabel('Số ẩn').selectOption('3');
      const A = [[1, 1, 1, 6], [0, 2, 5, -4], [2, 5, -1, 27]];
      for (let i = 0; i < 3; i++) {
        for (let k = 0; k < 3; k++) await win.getByLabel(`Hệ số ${'xyz'[k]} dòng ${i + 1}`).fill(String(A[i][k]));
        await win.getByLabel(`Vế phải dòng ${i + 1}`).fill(String(A[i][3]));
      }
      await r.getByText('Hệ có nghiệm duy nhất').waitFor();
      await r.getByText(/Giá trị gần đúng: ≈ 5;\s+≈ 3;\s+≈ -2/).waitFor();
      await win.screenshot({ path: path.join(SHOTS, '15-math-solve.png') });
    });

    await step('Dữ liệu cục bộ còn sau khi mở lại ứng dụng', async () => {
      await app.close();
      const app2 = await _electron.launch({ executablePath: electronBin, args: [DESKTOP, '--no-sandbox'], env: { ...process.env, EDU_USER_DATA_DIR: userData, EDU_SERVER_URL: SERVER } });
      const w2 = await app2.firstWindow();
      // Linux CI không có keyring ⇒ cần đăng nhập lại; Windows dùng DPAPI giữ phiên.
      if (await w2.getByLabel('Email').isVisible().catch(() => false)) {
        await w2.getByLabel('Email').fill(teacher.email);
        await w2.getByLabel('Mật khẩu').fill(teacher.password);
        await w2.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      }
      await w2.getByRole('navigation', { name: 'Phân hệ' }).getByRole('link', { name: 'Thư viện học liệu' }).click();
      await w2.waitForFunction(() => document.querySelectorAll('[data-testid="library-item"]').length === 3);
      assert.ok(existsSync(path.join(userData, 'library')));
      await app2.close();
    });
    console.log('ALL PHASE 3 E2E STEPS PASSED');
  } catch {
    await win.screenshot({ path: out('failure.png') }).catch(() => undefined);
    console.log('failure screenshot:', out('failure.png'));
    await app.close().catch(() => undefined);
    process.exit(1);
  }
})();
