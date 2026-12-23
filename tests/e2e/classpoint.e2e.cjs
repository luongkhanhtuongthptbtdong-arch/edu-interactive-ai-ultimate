/**
 * E2E "Trình chiếu kèm lớp học" (kiểu ClassPoint) trên ứng dụng Electron thật, chế độ lớp học trên máy này
 * (máy chủ nhúng) + 3 điện thoại học sinh (Chromium giả lập Pixel 7) vào lớp qua ĐỊA CHỈ MẠNG của máy.
 *
 *  1. Kích hoạt bằng mã của chủ sở hữu (khóa tạo trong ứng dụng, bản chạy từ mã nguồn tin khóa này).
 *  2. Nhập bài giảng có sẵn từ PDF (mô phỏng PowerPoint → Save As PDF): mỗi trang thành một slide ảnh.
 *  3. Thêm slide hoạt động: Đám mây từ, Trắc nghiệm (soạn tay), Bình chọn; AI tạo câu hỏi từ nội dung slide
 *     (máy chủ AI giả lập; câu sai đáp án bị phát hiện và không chèn được).
 *  4. Trình chiếu → Mở lớp → QR; điện thoại vào lớp, thấy đúng slide đang chiếu (có ảnh trang PDF), chuyển theo giáo viên,
 *     xem lại slide đã chiếu nhưng không xem trước slide chưa chiếu.
 *  5. Đám mây từ, trắc nghiệm (công bố đáp án), bình chọn — kết quả hiện trên màn chiếu; ẩn câu trả lời không phù hợp.
 *  6. Kết thúc lớp; phiên có trong "Lớp học trực tiếp"; xuất PowerPoint có slide ảnh và slide hoạt động.
 */
const { _electron, chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const { mkdtempSync, readFileSync, statSync, writeFileSync } = require('node:fs');
const { tmpdir, networkInterfaces } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const JSZip = require(require.resolve('jszip', { paths: [path.resolve(__dirname, '../../apps/desktop')] }));
const { makeLessonPdf, LESSON } = require('../fixtures/make-lesson-pdf.cjs');
const { makeLessonPptx } = require('../fixtures/make-lesson-pptx.cjs');
const zlib = require('node:zlib');
const { officeStub } = require('./office-stub.cjs');

/** Ảnh PNG thật (dải màu 320×200) để chèn vào slide. */
function makePng(w = 320, h = 200) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 255) / w; raw[o + 1] = 120; raw[o + 2] = (y * 255) / h; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const ROOT = path.resolve(__dirname, '../..');
const DESKTOP = path.join(ROOT, 'apps/desktop');
const electronBin = require(require.resolve('electron', { paths: [DESKTOP] }));
const SHOTS = path.join(ROOT, 'docs/screenshots');
const userData = mkdtempSync(path.join(tmpdir(), 'edu-e2e-cp-'));
const out = (f) => path.join(userData, f);
const PORT = String(19000 + Math.floor(Math.random() * 900));
const AI_PORT = 18700 + Math.floor(Math.random() * 90);
const LAN = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
if (!LAN) throw new Error('Máy kiểm thử cần ít nhất một địa chỉ IPv4 không phải loopback.');
const OWNER_PASS = 'Mat khau chu so huu 2026';

const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n    ${e.message}`);
    if (step.win) await step.win.screenshot({ path: out('fail.png') }).then(() => console.log(`    ảnh lỗi: ${out('fail.png')}`)).catch(() => {});
    throw e;
  }
};

const env = (extra = {}) => {
  const e = { ...process.env, EDU_USER_DATA_DIR: userData, EDU_LOCAL_PORT: PORT, EDU_DEV_OPENAI_BASE_URL: `http://127.0.0.1:${AI_PORT}/v1`, ...extra };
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
  const ai = spawn(process.execPath, [path.join(__dirname, 'mock-ai-server.mjs'), String(AI_PORT)], { stdio: 'ignore' });
  let a = await launch();
  step.win = a.win;
  const noProxyEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k)));
  const browser = await chromium.launch({ args: ['--no-proxy-server'], env: noProxyEnv });
  const phones = [];
  let joinUrl = '';
  try {
    await step('Kích hoạt chế độ lớp học trên máy này bằng mã của chủ sở hữu', async () => {
      await a.win.getByTestId('mode-local').waitFor();
      await a.win.getByLabel('Tên hiển thị của thầy/cô').fill('Thầy Trần Bình');
      await a.win.getByRole('button', { name: 'Dùng trên máy này' }).click();
      const machine = (await a.win.getByTestId('machine-code').textContent()).trim();
      await a.win.getByRole('button', { name: /Tôi là chủ sở hữu/ }).click();
      await a.stub([], out('khoa.json'));
      await a.win.getByLabel('Mật khẩu khóa mới', { exact: true }).fill(OWNER_PASS);
      await a.win.getByLabel('Nhập lại mật khẩu khóa mới').fill(OWNER_PASS);
      await a.win.getByRole('button', { name: 'Tạo khóa mới' }).click();
      await a.win.getByText(/Đã tạo và lưu khóa tại/).waitFor();
      await a.stub([], out('owner-public.pem'));
      await a.win.getByRole('button', { name: 'Lưu khóa công khai (.pem)' }).click();
      await a.win.getByText(/Đã lưu khóa công khai/).waitFor();
      await a.win.getByLabel('Mã máy (giáo viên gửi)').fill(machine);
      await a.win.getByLabel('Tên giáo viên / trường (để tự đối chiếu)').fill('Thầy Bình');
      await a.win.getByRole('button', { name: 'Tiêu chuẩn 1 năm' }).click();
      await a.win.getByRole('button', { name: 'Tạo mã kích hoạt' }).click();
      const code = await a.win.getByLabel('Mã kích hoạt vừa tạo').inputValue();
      await a.app.close();
      a = await launch({ EDU_EXTRA_PUBLIC_KEYS_FILE: out('owner-public.pem') });
      step.win = a.win;
      await a.win.getByLabel('Mã kích hoạt (bắt đầu bằng EDU1.)').fill(code);
      await a.win.getByRole('button', { name: 'Kích hoạt' }).click();
      await a.win.getByText('Lớp học trên máy này').waitFor({ timeout: 60_000 });
      await a.win.evaluate((ip) => window.edu.localClass.setAddress(ip), LAN);
    });

    await step('Cài đặt AI (API key của giáo viên, máy chủ AI giả lập)', async () => {
      await a.nav(/Cài đặt AI/);
      await a.win.getByLabel('API key OpenAI (GPT)').fill('sk-mock-e2e-0000000000005678');
      await a.win.getByRole('button', { name: 'Kiểm tra key mới' }).first().click();
      await a.win.getByText(/Kết nối thành công .* 2 mô hình khả dụng/).waitFor();
      await a.win.getByRole('button', { name: 'Lưu key' }).first().click();
      await a.win.getByText('Đã cấu hình …5678').waitFor();
      await a.win.getByLabel('Mô hình OpenAI').fill('gpt-4.1-mini');
      await a.win.getByRole('button', { name: 'Lưu cấu hình' }).click();
      await a.win.getByText('Đã lưu cấu hình AI.').waitFor();
    });

    await step('Nhập bài giảng PDF (3 trang) → 3 slide ảnh toàn trang, giữ chữ của trang cho AI', async () => {
      writeFileSync(out('ham-so-bac-hai.pdf'), makeLessonPdf(LESSON));
      await a.nav('Thiết kế bài trình chiếu');
      await a.stub([out('ham-so-bac-hai.pdf')], out('x'));
      await a.win.getByRole('button', { name: 'Nhập bài giảng (PowerPoint, PDF)' }).click();
      await a.win.getByLabel('Tên bài trình chiếu').waitFor({ timeout: 60_000 });
      assert.equal(await a.win.getByLabel('Tên bài trình chiếu').inputValue(), 'ham-so-bac-hai');
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 3);
      // Ảnh trang đã vẽ (không trống): ảnh trong khung xem trước có kích thước thật
      const img = a.win.locator('.edu-slide.l-picture img').first();
      await img.waitFor();
      await a.win.waitForFunction(() => {
        const i = document.querySelector('.edu-slide.l-picture img');
        return i && i.complete && i.naturalWidth >= 1900;
      });
      assert.match(await a.win.getByLabel(/Văn bản của trang/).inputValue(), /Ham so y = ax\^2/);
      await a.win.getByLabel('Môn').selectOption('Toán');
    });

    await step('Thêm slide hoạt động: đám mây từ, trắc nghiệm (soạn tay), bình chọn', async () => {
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      await list.getByRole('button', { name: 'Slide 1' }).click();
      await a.win.getByRole('tab', { name: 'Tương tác' }).click();
      await a.win.getByRole('button', { name: 'Đám mây từ', exact: true }).click();
      await a.win.getByLabel('Câu hỏi / yêu cầu').fill('Một từ em nghĩ tới khi nghe "parabol"?');
      await a.win.getByLabel('Mỗi học sinh gửi tối đa').selectOption('2');
      await list.getByRole('button', { name: 'Slide 3' }).click();
      await a.win.getByRole('button', { name: 'Trắc nghiệm nhiều lựa chọn', exact: true }).click();
      await a.win.getByRole('button', { name: 'Soạn câu hỏi' }).click();
      await a.win.getByLabel(/Đề bài/).fill('Đỉnh của parabol $y = x^2 - 4x + 3$ là');
      const opts = ['$I(2;-1)$', '$I(-2;15)$', '$I(1;0)$', '$I(3;0)$'];
      for (const [i, o] of opts.entries()) await a.win.getByPlaceholder(`Phương án ${'ABCD'[i]}`).fill(o);
      await a.win.getByLabel('Đáp án A').check();
      await a.win.getByRole('button', { name: 'Lưu câu hỏi' }).click();
      await a.win.getByRole('button', { name: 'Sửa câu hỏi' }).waitFor();
      await a.win.getByRole('button', { name: 'Bình chọn', exact: true }).click();
      await a.win.getByLabel('Câu hỏi / yêu cầu').fill('Em hiểu bài đến đâu?');
      await a.win.getByLabel('Phương án bình chọn A').fill('Rất rõ');
      await a.win.getByLabel('Phương án bình chọn B').fill('Cần xem lại');
    });

    await step('AI tạo câu hỏi từ nội dung slide: câu sai đáp án bị đánh dấu lỗi, chỉ chèn câu đạt', async () => {
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      await list.getByRole('button', { name: 'Slide 3' }).click(); // trang "Do thi la parabol"
      await a.win.getByRole('button', { name: 'AI tạo câu hỏi từ slide' }).click();
      const dlg = a.win.getByRole('dialog', { name: 'AI tạo câu hỏi từ nội dung slide' });
      await dlg.getByText(/Nội dung gửi cho AI/).click();
      await dlg.getByText('Truc doi xung x = -b/2a').waitFor();
      await dlg.getByRole('button', { name: 'Tạo câu hỏi' }).click();
      await dlg.getByText(/Kiểm chứng AI chọn phương án A nhưng đáp án là B/).waitFor({ timeout: 30_000 });
      const boxes = dlg.getByRole('checkbox');
      assert.equal(await boxes.count(), 3);
      assert.equal(await boxes.nth(1).isDisabled(), true, 'câu sai đáp án không được chèn');
      await a.win.screenshot({ path: path.join(SHOTS, '37-ai-questions-from-slide.png') });
      await dlg.getByRole('button', { name: /Chèn 2 slide câu hỏi sau slide 3/ }).click();
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 8);
      // Bỏ bớt 2 slide AI để bài ngắn gọn (giữ nguyên luồng chính); giáo viên có quyền xóa như mọi slide.
      for (const n of [4, 4]) {
        await list.getByRole('button', { name: `Slide ${n}` }).click();
        await a.win.getByRole('button', { name: 'Xóa slide' }).click();
      }
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 6);
      await a.win.getByRole('button', { name: /^Lưu/ }).click();
      await a.win.getByText('Đã lưu bài trình chiếu.').waitFor();
      await list.getByRole('button', { name: 'Slide 3' }).click();
      await a.win.screenshot({ path: path.join(SHOTS, '35-slide-editor-activities.png') });
    });
    // Thứ tự slide: 1 trang PDF 1 · 2 đám mây từ · 3 trang PDF 2 · 4 trắc nghiệm · 5 bình chọn · 6 trang PDF 3

    await step('Trình chiếu → Mở lớp → mã QR là địa chỉ mạng của laptop', async () => {
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      await list.getByRole('button', { name: 'Slide 1' }).click();
      await a.win.getByRole('button', { name: 'Trình chiếu + lớp học' }).click();
      const show = a.win.getByRole('dialog', { name: 'Trình chiếu' });
      await show.getByRole('button', { name: 'Mở lớp cho học sinh (QR)' }).click();
      await show.getByRole('button', { name: 'Mở lớp và hiện mã QR' }).click();
      const code = (await show.getByTestId('join-code').textContent()).trim();
      assert.match(code, /^\d{6}$/);
      assert.equal((await show.getByTestId('join-url').textContent()).trim(), `http://${LAN}:${PORT}/join/`);
      joinUrl = `http://${LAN}:${PORT}/join/?code=${code}`;
      await show.getByRole('img', { name: /Mã QR vào lớp/ }).waitFor();
      await show.getByText(/Đang gửi ảnh slide/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => undefined);
      await a.win.screenshot({ path: path.join(SHOTS, '36-presenter-qr.png') });
    });

    await step('3 điện thoại quét QR, vào lớp, thấy đúng slide đang chiếu (ảnh trang PDF tải được)', async () => {
      for (const name of ['Minh', 'Hà', 'Khoa']) {
        const ctx = await browser.newContext({ ...devices['Pixel 7'] });
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(joinUrl);
        await p.getByText('ham-so-bac-hai').waitFor();
        await p.getByLabel('Họ và tên của em').fill(name);
        await p.getByRole('button', { name: 'Vào lớp' }).click();
        await p.getByText('● Trực tiếp').waitFor();
        await p.getByTestId('slide-pos').filter({ hasText: 'Slide 1/6' }).waitFor();
        await p.waitForFunction(() => {
          const i = document.querySelector('[data-testid="slide"] img');
          return i && i.complete && i.naturalWidth >= 1900;
        });
        phones.push({ p, errors, name });
      }
      const show = a.win.getByRole('dialog', { name: 'Trình chiếu' });
      await show.getByTestId('joined-count').filter({ hasText: '3' }).waitFor();
      await phones[0].p.screenshot({ path: path.join(SHOTS, '38-phone-slide.png') });
      await show.getByRole('button', { name: 'Bắt đầu trình chiếu →' }).click();
    });

    const show = () => a.win.getByRole('dialog', { name: 'Trình chiếu' });
    const toolbar = () => show().getByRole('toolbar', { name: 'Điều khiển trình chiếu' });

    await step('Đám mây từ: điện thoại chuyển theo slide, gửi từ; màn chiếu hiện đám mây; ẩn từ không phù hợp', async () => {
      await a.win.keyboard.press('ArrowRight');
      await toolbar().getByTestId('slide-number').filter({ hasText: '2/6' }).waitFor();
      await toolbar().getByRole('button', { name: /Bắt đầu hoạt động/ }).click();
      const words = [['Đối xứng', 'cong'], ['đối xứng'], ['xấu xí']];
      for (const [i, ph] of phones.entries()) {
        await ph.p.getByLabel('Từ khóa 1').waitFor();
        for (const [k, w] of words[i].entries()) await ph.p.getByLabel(`Từ khóa ${k + 1}`).fill(w);
        await ph.p.getByRole('button', { name: 'Gửi', exact: true }).click();
        await ph.p.getByText('✓ Đã gửi').waitFor();
      }
      await show().getByTestId('live-count').filter({ hasText: '3/3' }).waitFor();
      await toolbar().getByRole('button', { name: 'Kết quả (R)' }).click();
      const res = show().getByRole('region', { name: 'Kết quả hoạt động' });
      await res.getByTestId('word-cloud').getByText('Đối xứng').waitFor();
      await res.getByText('Danh sách từ (ẩn từ không phù hợp)').click();
      a.win.once('dialog', (d) => d.accept());
      await res.getByRole('button', { name: 'Ẩn câu trả lời của Khoa' }).click();
      await res.getByTestId('word-cloud').getByText('xấu xí').waitFor({ state: 'detached' });
      await res.getByText('Danh sách từ (ẩn từ không phù hợp)').click();
      await a.win.screenshot({ path: path.join(SHOTS, '39-presenter-word-cloud.png') });
      await res.getByRole('button', { name: 'Đóng kết quả' }).click();
    });

    await step('Xem lại slide đã chiếu trên điện thoại, không xem trước slide chưa chiếu', async () => {
      await a.win.keyboard.press('ArrowRight');
      await phones[1].p.getByTestId('slide-pos').filter({ hasText: 'Slide 3/6' }).waitFor();
      const p = phones[1].p;
      assert.equal(await p.getByRole('button', { name: 'Slide sau' }).isDisabled(), true);
      await p.getByRole('button', { name: 'Slide trước' }).click();
      await p.getByRole('button', { name: 'Slide trước' }).click();
      await p.getByTestId('slide-pos').filter({ hasText: 'Slide 1/6' }).waitFor();
      await p.getByRole('button', { name: /Theo slide đang chiếu \(3\)/ }).click();
      await p.getByTestId('slide-pos').filter({ hasText: 'Slide 3/6' }).waitFor();
      const r = await p.evaluate(async () => {
        const t = JSON.parse(localStorage.getItem('edu-live-join')).token;
        return (await fetch('/api/play/slide/5', { headers: { 'X-Participant-Token': t } })).status;
      });
      assert.equal(r, 404);
    });

    await step('Trắc nghiệm: học sinh trả lời, không lộ đáp án; công bố → điện thoại thấy đúng/sai', async () => {
      await a.win.keyboard.press('ArrowRight');
      await toolbar().getByTestId('slide-number').filter({ hasText: '4/6' }).waitFor();
      await toolbar().getByRole('button', { name: /Bắt đầu hoạt động/ }).click();
      for (const [i, ph] of phones.entries()) {
        await ph.p.getByText('Đỉnh của parabol').first().waitFor();
        await ph.p.getByRole('button', { name: i < 2 ? /^A/ : /^B/ }).click();
        await ph.p.getByRole('button', { name: 'Nộp bài' }).click();
        await ph.p.getByText('✓ Đã nộp').waitFor();
      }
      await show().getByTestId('live-count').filter({ hasText: '3/3' }).waitFor();
      await toolbar().getByRole('button', { name: 'Công bố đáp án (A)' }).click();
      const res = show().getByRole('region', { name: 'Kết quả hoạt động' });
      await res.getByText(/2.*đúng.*67%/).waitFor();
      await phones[0].p.getByTestId('result').getByText(/Chính xác!/).waitFor();
      await phones[2].p.getByTestId('result').getByText(/Chưa chính xác/).waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '40-presenter-mcq-results.png') });
      await phones[2].p.screenshot({ path: path.join(SHOTS, '41-phone-mcq-result.png') });
      await res.getByRole('button', { name: 'Đóng kết quả' }).click();
    });

    await step('Bình chọn (không tính điểm) rồi kết thúc lớp khi thoát trình chiếu', async () => {
      await a.win.keyboard.press('ArrowRight');
      await toolbar().getByRole('button', { name: /Bắt đầu hoạt động/ }).click();
      for (const [i, ph] of phones.entries()) {
        await ph.p.getByText('Em hiểu bài đến đâu?').first().waitFor();
        await ph.p.getByText('Không tính điểm').waitFor();
        await ph.p.getByRole('button', { name: i === 0 ? /Cần xem lại/ : /Rất rõ/ }).click();
        await ph.p.getByRole('button', { name: 'Gửi', exact: true }).click();
      }
      await show().getByTestId('live-count').filter({ hasText: '3/3' }).waitFor();
      await toolbar().getByRole('button', { name: 'Dừng nhận câu trả lời (B)' }).click();
      const res = show().getByRole('region', { name: 'Kết quả hoạt động' });
      await res.getByText('2 · 67%').waitFor();
      await a.win.keyboard.press('Escape');
      await a.win.keyboard.press('Escape');
      await a.win.getByRole('alertdialog', { name: 'Thoát trình chiếu' }).getByRole('button', { name: 'Kết thúc lớp và thoát' }).click();
      await show().waitFor({ state: 'detached' });
      await phones[0].p.getByText('Phiên học đã kết thúc').waitFor();
      // Khảo sát không tính điểm: điểm tối đa chỉ gồm câu trắc nghiệm
      await phones[0].p.getByTestId('summary-score').filter({ hasText: '0,25 / 0,25' }).waitFor();
      await phones[2].p.getByTestId('summary-score').filter({ hasText: '0 / 0,25' }).waitFor();
      for (const ph of phones) assert.deepEqual(ph.errors, [], `lỗi trang của ${ph.name}`);
    });

    await step('Phiên có trong "Lớp học trực tiếp" (đám mây từ, bình chọn hiển thị đúng)', async () => {
      await a.nav('Lớp học tương tác trực tiếp');
      await a.win.getByRole('button', { name: 'ham-so-bac-hai', exact: true }).first().click();
      const qlist = a.win.getByRole('region', { name: 'Danh sách câu hỏi' });
      await qlist.getByRole('button', { name: /^C1/ }).click();
      await a.win.getByRole('region', { name: 'Hoạt động 1' }).getByTestId('word-cloud').getByText('Đối xứng').waitFor();
      await qlist.getByRole('button', { name: /^C3/ }).click();
      await a.win.getByRole('region', { name: 'Hoạt động 3' }).getByText('Em hiểu bài đến đâu?').waitFor();
    });

    await step('Xuất PowerPoint: slide ảnh trang PDF + slide hoạt động (đáp án trong ghi chú)', async () => {
      await a.nav('Thiết kế bài trình chiếu');
      await a.win.getByRole('button', { name: 'ham-so-bac-hai', exact: true }).click();
      await a.stub([], out('bai-giang.pptx'));
      await a.win.getByRole('tab', { name: 'Trình chiếu' }).click();
      await a.win.getByRole('button', { name: 'Xuất PowerPoint' }).click();
      await a.win.getByText(/Đã xuất PowerPoint/).waitFor({ timeout: 60_000 });
      assert.ok(statSync(out('bai-giang.pptx')).size > 20_000);
      const zip = await JSZip.loadAsync(readFileSync(out('bai-giang.pptx')));
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
      assert.equal(slides.length, 6);
      const media = Object.keys(zip.files).filter((f) => f.startsWith('ppt/media/'));
      assert.ok(media.length >= 3, `có ảnh trang PDF trong pptx (${media.length})`);
      const s4 = await zip.file('ppt/slides/slide4.xml').async('string');
      assert.match(s4, /Đỉnh của parabol/);
      const notes = (await Promise.all(Object.keys(zip.files).filter((f) => /notesSlide\d+\.xml$/.test(f)).map((f) => zip.file(f).async('string')))).join('\n');
      assert.match(notes, /Đáp án: A/);
    });

    await step('Trang chủ → AI soạn bài trình chiếu: slide + hoạt động; câu sai đáp án được đánh dấu "CẦN KIỂM TRA"', async () => {
      await a.nav('Trang chủ');
      await a.win.getByRole('button', { name: /AI soạn bài trình chiếu/ }).click();
      const dlg = a.win.getByRole('dialog', { name: 'AI soạn bài trình chiếu tương tác' });
      await dlg.getByLabel('Bài / chủ đề').fill('Phương trình bậc hai một ẩn');
      await dlg.getByLabel('Lớp').selectOption('9');
      await dlg.getByRole('button', { name: 'Soạn bằng AI' }).click();
      await a.win.getByText(/đã soạn 8 slide, 5 hoạt động tương tác/).waitFor({ timeout: 60_000 });
      await a.win.getByText(/Có 1 câu nghi sai đáp án \(slide 6\)/).waitFor();
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 8);
      assert.equal(await a.win.getByLabel('Tên bài trình chiếu').inputValue(), 'Phương trình bậc hai một ẩn');
      await list.getByRole('button', { name: 'Slide 6' }).click();
      assert.match(await a.win.getByLabel('Ghi chú người trình bày').inputValue(), /^⚠ CẦN KIỂM TRA: .*/);
      // Giáo viên sửa đáp án: Δ = 16 − 12 = 4 → phương án A
      await a.win.getByRole('button', { name: 'Sửa câu hỏi' }).click();
      await a.win.getByLabel('Đáp án A').check();
      await a.win.getByRole('button', { name: 'Lưu câu hỏi' }).click();
      await a.win.getByRole('button', { name: 'Sửa câu hỏi' }).waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '44-ai-deck.png') });
    });

    await step('Thiết kế kiểu PowerPoint: hộp chữ có công thức, hình, ảnh từ máy; kéo thả, hoàn tác/làm lại; gõ trực tiếp trên slide', async () => {
      const list = a.win.getByRole('complementary', { name: 'Danh sách slide' });
      await list.getByRole('button', { name: 'Slide 3' }).click();
      const canvas = a.win.getByTestId('slide-canvas');
      // Bấm đúp vào tiêu đề trên slide để gõ trực tiếp
      await canvas.getByRole('button', { name: 'Tiêu đề (bấm đúp để gõ)' }).dblclick();
      const t = canvas.getByLabel('Gõ tiêu đề');
      await t.fill('Định nghĩa phương trình bậc hai');
      await t.press('Enter');
      await canvas.locator('.edu-slide h1').filter({ hasText: 'Định nghĩa phương trình bậc hai' }).waitFor();
      await a.win.getByRole('tab', { name: 'Chèn' }).click();
      await a.win.getByRole('button', { name: 'Công thức', exact: true }).click();
      const fmt = a.win.getByRole('complementary', { name: 'Định dạng' });
      await fmt.getByLabel(/^Chữ/).fill('Ghi nhớ: $\\Delta = b^2 - 4ac$');
      await canvas.locator('.edu-slide .el .katex').first().waitFor();
      const x0 = Number(await fmt.getByLabel('Trái').inputValue());
      const box = await canvas.getByRole('button', { name: /^Hộp chữ: Ghi nhớ/ }).boundingBox();
      await a.win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await a.win.mouse.down();
      await a.win.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 6 });
      await a.win.mouse.up();
      const x1 = Number(await fmt.getByLabel('Trái').inputValue());
      assert.ok(x1 > x0 + 50, `kéo hộp chữ: ${x0} → ${x1}`);
      await a.win.getByRole('button', { name: 'Ngôi sao', exact: true }).click();
      await fmt.getByLabel(/^Chữ/).fill('Nhớ!');
      await canvas.locator('.edu-slide .el-shape.s-star').waitFor();
      // Hoàn tác: bỏ chữ "Nhớ!" rồi bỏ ngôi sao; làm lại 2 lần đưa ngôi sao và chữ trở lại
      await canvas.click({ position: { x: 5, y: 5 } });
      await a.win.keyboard.press('Control+z');
      await a.win.keyboard.press('Control+z');
      await canvas.locator('.edu-slide .el-shape.s-star').waitFor({ state: 'detached' });
      await a.win.keyboard.press('Control+y');
      await canvas.locator('.edu-slide .el-shape.s-star').waitFor();
      await a.win.keyboard.press('Control+y');
      await canvas.locator('.edu-slide .el-shape.s-star').filter({ hasText: 'Nhớ!' }).waitFor();
      // Ảnh từ máy
      writeFileSync(out('hinh.png'), makePng());
      await a.stub([out('hinh.png')], out('x'));
      await a.win.getByRole('button', { name: 'Ảnh từ máy' }).click();
      await canvas.locator('.edu-slide .el-img img').waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '45-editor-powerpoint.png') });
      await a.win.getByRole('button', { name: /^Lưu/ }).click();
      await a.win.getByText('Đã lưu bài trình chiếu.').waitFor();
    });

    await step('Xuất PowerPoint: hộp chữ, hình, ảnh đặt tự do thành đối tượng PowerPoint thật', async () => {
      await a.stub([], out('ai-deck.pptx'));
      await a.win.getByRole('tab', { name: 'Trình chiếu' }).click();
      await a.win.getByRole('button', { name: 'Xuất PowerPoint' }).click();
      await a.win.getByText(/Đã xuất PowerPoint/).waitFor({ timeout: 60_000 });
      const zip = await JSZip.loadAsync(readFileSync(out('ai-deck.pptx')));
      const s3 = await zip.file('ppt/slides/slide3.xml').async('string');
      assert.match(s3, /Định nghĩa phương trình bậc hai/);
      assert.match(s3, /prst="star5"/);
      assert.match(s3, /<a:t>Nhớ!<\/a:t>/);
      assert.match(s3, /<p:pic>/);
      const notes = (await Promise.all(Object.keys(zip.files).filter((f) => /notesSlide\d+\.xml$/.test(f)).map((f) => zip.file(f).async('string')))).join('\n');
      assert.ok(notes.includes('\\Delta = b^2 - 4ac'), 'LaTeX của hộp chữ công thức trong ghi chú');
    });

    await step('Trang chủ → Mở lớp – QR: chọn bài, lớp mở và mã QR hiện ngay', async () => {
      await a.win.getByRole('button', { name: 'Đóng trình soạn' }).click();
      await a.nav('Trang chủ');
      await a.win.getByRole('button', { name: /Mở lớp – QR/ }).click();
      const dlg = a.win.getByRole('dialog', { name: 'Mở lớp – chọn bài để dạy' });
      await dlg.getByRole('listitem').filter({ hasText: 'Phương trình bậc hai một ẩn' }).getByRole('button', { name: /Dạy – hiện QR/ }).click();
      const show = a.win.getByRole('dialog', { name: 'Trình chiếu' });
      const code = (await show.getByTestId('join-code').textContent({ timeout: 30_000 })).trim();
      assert.match(code, /^\d{6}$/);
      await show.getByRole('img', { name: /Mã QR vào lớp/ }).waitFor();
      const ctx = await browser.newContext({ ...devices['Pixel 7'] });
      const ph = await ctx.newPage();
      await ph.goto(`http://${LAN}:${PORT}/join/?code=${code}`);
      await ph.getByLabel('Họ và tên của em').fill('Cường');
      await ph.getByRole('button', { name: 'Vào lớp' }).click();
      await ph.getByText('● Trực tiếp').waitFor();
      await ph.getByTestId('slide-pos').filter({ hasText: 'Slide 1/8' }).waitFor();
      await a.win.screenshot({ path: path.join(SHOTS, '46-home-qr.png') });
      await a.win.keyboard.press('Escape');
      await a.win.keyboard.press('Escape');
      await a.win.getByRole('alertdialog', { name: 'Thoát trình chiếu' }).getByRole('button', { name: 'Kết thúc lớp và thoát' }).click();
      await show.waitFor({ state: 'detached' });
      await ph.getByText('Phiên học đã kết thúc').waitFor();
      await ctx.close();
    });

    await step('PowerPoint Add-in trên máy này: task pane qua https://localhost, đăng nhập bằng mã ghép nối', async () => {
      await a.nav('Lớp học tương tác trực tiếp');
      const card = a.win.locator('details[aria-label="PowerPoint Add-in"]');
      await card.locator('summary').click();
      // Môi trường kiểm thử là Linux: nút cài một chạm (registry Windows) bị tắt và có lý do rõ ràng.
      await card.getByText(/Cài một chạm chỉ có trên Windows/).waitFor();
      assert.equal(await card.getByRole('button', { name: 'Cài vào PowerPoint' }).isDisabled(), true);
      const url = (await card.getByTestId('addin-url').textContent()).trim();
      assert.match(url, /^https:\/\/localhost:\d+\/addin\/$/);
      await card.getByRole('button', { name: 'Lấy mã ghép nối' }).click();
      const code = (await card.getByTestId('pair-code').textContent()).replace(/\D/g, '');
      assert.match(code, /^\d{6}$/);
      await a.win.screenshot({ path: path.join(SHOTS, '47-addin-pairing.png') });
      // Mở một lớp (Trang chủ → Mở lớp – QR) để task pane có phiên đang mở.
      await a.nav('Trang chủ');
      await a.win.getByRole('button', { name: /Mở lớp – QR/ }).click();
      await a.win.getByRole('dialog', { name: 'Mở lớp – chọn bài để dạy' }).getByRole('listitem').filter({ hasText: 'Phương trình bậc hai một ẩn' }).getByRole('button', { name: /Dạy – hiện QR/ }).click();
      const show = a.win.getByRole('dialog', { name: 'Trình chiếu' });
      const joinCode = (await show.getByTestId('join-code').textContent({ timeout: 30_000 })).trim();
      // Task pane mở trong Chromium (thay PowerPoint): Office.js giả lập; chứng chỉ localhost chưa được hệ điều hành
      // kiểm thử tin cậy nên bỏ qua kiểm tra chứng chỉ ở trình duyệt này (việc tin cậy được kiểm ở kiểm thử máy chủ).
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 });
      const pane = await ctx.newPage();
      await pane.route('https://appsforoffice.microsoft.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: officeStub({ PowerPointApi: '1.4', ImageCoercion: '1.2' }) }));
      await pane.goto(url);
      await pane.getByLabel('Mã ghép nối').fill('000000' === code ? '111111' : '000000');
      await pane.getByRole('button', { name: 'Kết nối' }).click();
      await pane.getByRole('alert').filter({ hasText: 'Mã ghép nối không đúng.' }).waitFor();
      await pane.getByLabel('Mã ghép nối').fill(`${code.slice(0, 3)} ${code.slice(3)}`);
      await pane.getByRole('button', { name: 'Kết nối' }).click();
      await pane.getByLabel('Mã ghép nối').waitFor({ state: 'detached' });
      await pane.getByRole('button', { name: /Phương trình bậc hai một ẩn/ }).click();
      await pane.getByTestId('join-code').filter({ hasText: joinCode }).waitFor();
      await pane.screenshot({ path: path.join(SHOTS, '48-addin-taskpane-local.png') });
      await ctx.close();
      await a.win.keyboard.press('Escape');
      await a.win.keyboard.press('Escape');
      await a.win.getByRole('alertdialog', { name: 'Thoát trình chiếu' }).getByRole('button', { name: 'Kết thúc lớp và thoát' }).click();
      await show.waitFor({ state: 'detached' });
    });

    // Nhập PowerPoint trực tiếp. Môi trường kiểm thử (Linux) không có Microsoft PowerPoint: thử bằng LibreOffice
    // và bằng cách tự đọc tệp khi máy không có phần mềm chuyển đổi.
    writeFileSync(out('Bài giảng hàm số.pptx'), await makeLessonPptx());
    const relaunch = async (converters) => {
      await a.app.close();
      a = await launch({ EDU_EXTRA_PUBLIC_KEYS_FILE: out('owner-public.pem'), EDU_DEV_PPTX_CONVERTERS: converters });
      step.win = a.win;
      await a.win.getByText('Lớp học trên máy này').waitFor({ timeout: 60_000 });
      await a.nav('Thiết kế bài trình chiếu');
      await a.stub([out('Bài giảng hàm số.pptx')], out('x'));
      await a.win.getByRole('button', { name: 'Nhập bài giảng (PowerPoint, PDF)' }).click();
      await a.win.getByLabel('Tên bài trình chiếu').waitFor({ timeout: 240_000 });
      assert.equal(await a.win.getByLabel('Tên bài trình chiếu').inputValue(), 'Bài giảng hàm số');
      return a.win.getByRole('complementary', { name: 'Danh sách slide' });
    };

    await step('Nhập PowerPoint (.pptx) bằng LibreOffice trên máy: giữ hình thức, bỏ slide ẩn, chữ + ghi chú lấy từ tệp', async () => {
      const list = await relaunch('libreoffice');
      await a.win.getByText(/Đã nhập 3 slide bằng LibreOffice trên máy — giữ nguyên hình thức/).waitFor();
      await a.win.getByText(/Đã bỏ qua 1 slide đang ẩn/).waitFor();
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 3);
      await list.getByRole('button', { name: 'Slide 2' }).click();
      assert.equal(await a.win.getByLabel('Tiêu đề', { exact: true }).inputValue(), 'Định nghĩa');
      assert.match(await a.win.getByLabel(/Văn bản của trang/).inputValue(), /- Hàm số y = ax² \+ bx \+ c với a ≠ 0/);
      assert.equal(await a.win.getByLabel('Ghi chú người trình bày').inputValue(), 'Nhấn mạnh điều kiện a ≠ 0.');
      await a.win.waitForFunction(() => {
        const i = document.querySelector('.edu-slide.l-picture img');
        return i && i.complete && i.naturalWidth >= 1900;
      });
      await list.getByRole('button', { name: 'Slide 3' }).click();
      assert.equal(await a.win.getByLabel('Ghi chú người trình bày').inputValue(), 'Vẽ bảng giá trị trước khi vẽ đồ thị.');
      await a.win.screenshot({ path: path.join(SHOTS, '42-import-pptx.png') });
      await a.win.getByRole('button', { name: /^Lưu/ }).click();
      await a.win.getByText('Đã lưu bài trình chiếu.').waitFor();
    });

    await step('Máy không có PowerPoint/LibreOffice: tự đọc tệp .pptx (chữ, ảnh, ghi chú), báo rõ bố cục gốc không giữ được', async () => {
      const list = await relaunch('');
      await a.win.getByText(/Máy chưa có Microsoft PowerPoint hoặc LibreOffice nên chỉ lấy được chữ, ảnh và ghi chú của 3 slide/).waitFor();
      assert.equal(await list.getByRole('button', { name: /^Slide \d+$/ }).count(), 3);
      assert.equal(await a.win.getByLabel('Bố cục').inputValue(), 'title');
      await list.getByRole('button', { name: 'Slide 3' }).click();
      assert.equal(await a.win.getByLabel('Bố cục').inputValue(), 'image');
      await a.win.locator('.edu-slide.l-image img').first().waitFor();
      assert.equal(await a.win.getByLabel('Ghi chú người trình bày').inputValue(), 'Vẽ bảng giá trị trước khi vẽ đồ thị.');
      await a.win.screenshot({ path: path.join(SHOTS, '43-import-pptx-text-only.png') });
      await a.win.getByRole('button', { name: /^Lưu/ }).click();
      await a.win.getByText('Đã lưu bài trình chiếu.').waitFor();
    });
    console.log('E2E trình chiếu kèm lớp học (kiểu ClassPoint): TẤT CẢ ĐẠT');
  } finally {
    await browser.close().catch(() => undefined);
    await a.app.close().catch(() => undefined);
    ai.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
