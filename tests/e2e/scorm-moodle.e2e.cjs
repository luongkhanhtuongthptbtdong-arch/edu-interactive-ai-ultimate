/* Kiểm thử gói SCORM do EDU INTERACTIVE xuất ra trên LMS THẬT (Moodle).
 *
 * Yêu cầu: một Moodle đã cài (CLI install) đang chạy, PHP CLI dùng được.
 *   MOODLE_DIR=/opt/lms/moodle MOODLE_URL=http://127.0.0.1:8090 node tests/e2e/scorm-moodle.e2e.cjs <goi-1.2.zip> <goi-2004.zip>
 *
 * Mỗi gói phải là gói có 2 slide + bài kiểm tra 2 câu (câu 1 trắc nghiệm đáp án B, câu 2 trả lời ngắn "9"),
 * như gói do tests/e2e/scorm-export.e2e.cjs tạo qua giao diện Desktop. Kịch bản:
 *   1. Tạo khóa học + học sinh + hoạt động SCORM bằng API PHP của Moodle (Moodle tự phân tích imsmanifest.xml).
 *   2. Học sinh đăng nhập, mở hoạt động, xem slide, làm bài (1 đúng 1 sai => 50% => Đạt với ngưỡng 50), nộp.
 *   3. Rời trang (SCO gọi LMSFinish/Terminate), đọc dữ liệu Moodle lưu + điểm sổ điểm.
 */
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { chromium } = require('playwright');

const MOODLE_DIR = process.env.MOODLE_DIR || '/opt/lms/moodle';
const MOODLE_URL = (process.env.MOODLE_URL || 'http://127.0.0.1:8090').replace(/\/$/, '');
const SHOTS = process.env.SHOTS_DIR || join(__dirname, '..', '..', 'docs', 'screenshots');
const zips = process.argv.slice(2);
if (zips.length === 0) {
  console.error('Cần đường dẫn gói SCORM .zip');
  process.exit(2);
}

const php = (script, args) => execFileSync('php', [join(__dirname, 'moodle', script), MOODLE_DIR, ...args.map(String)], { cwd: MOODLE_DIR, encoding: 'utf8' });
const results = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
    console.log('PASS', name);
  } catch (e) {
    results.push(['FAIL', name]);
    console.log('FAIL', name, '\n  ', e && e.message ? e.message.split('\n').slice(0, 6).join('\n   ') : e);
  }
};
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

(async () => {
  let setup;
  await step('Moodle nhập gói (phân tích imsmanifest.xml) và tạo hoạt động SCORM', async () => {
    setup = JSON.parse(php('setup-scorm-course.php', zips).trim().split('\n').pop());
    assert(setup.activities.length === zips.length, 'thiếu hoạt động');
    for (const a of setup.activities) assert(['SCORM_1.2', 'SCORM_1.3'].includes(a.version), `Moodle nhận phiên bản ${a.version}`);
  });
  if (!setup) process.exit(1);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await step('Học sinh đăng nhập Moodle', async () => {
    await page.goto(`${MOODLE_URL}/login/index.php`);
    await page.fill('#username', setup.student);
    await page.fill('#password', setup.password);
    await page.click('#loginbtn');
    await page.waitForURL((u) => !u.pathname.includes('/login/'), { timeout: 30000 });
  });

  for (const a of setup.activities) {
    const label = a.version === 'SCORM_1.2' ? 'SCORM 1.2' : 'SCORM 2004';
    await step(`${label}: mở trong Moodle, SCO tìm thấy API của LMS`, async () => {
      await page.goto(`${MOODLE_URL}/mod/scorm/view.php?id=${a.cmid}`);
      // skipview = luôn vào thẳng trình phát.
      await page.waitForURL(/player\.php/, { timeout: 30000 });
      const sco = page.frameLocator('#scorm_object');
      await sco.getByTestId('lms-status').filter({ hasText: 'Đang ghi kết quả' }).waitFor({ timeout: 30000 });
      await sco.locator('.edu-slide').first().waitFor();
    });
    await step(`${label}: xem slide, làm bài, nộp`, async () => {
      const sco = page.frameLocator('#scorm_object');
      await sco.getByRole('button', { name: 'Tiếp ›' }).click();
      await sco.locator('.edu-slide .katex').first().waitFor(); // slide 2 có công thức (KaTeX)
      await sco.getByRole('button', { name: 'Làm bài kiểm tra' }).click();
      await sco.locator('label.opt').nth(1).click(); // B = 4: đúng
      await sco.getByLabel('Câu trả lời câu 2').fill('8'); // sai (đáp án 9)
      await sco.getByRole('button', { name: 'Nộp bài' }).click();
      const res = sco.getByTestId('result');
      await res.waitFor();
      const t = await res.textContent();
      assert(t.includes('50%') && t.includes('ĐẠT'), `kết quả hiển thị: ${t}`);
      await page.screenshot({ path: join(SHOTS, `24-scorm-moodle-${a.version === 'SCORM_1.2' ? '12' : '2004'}.png`) });
    });
    await step(`${label}: Moodle lưu trạng thái, điểm, thời gian, từng câu và cập nhật sổ điểm`, async () => {
      // Rời khỏi trình phát: SCO gọi LMSFinish/Terminate.
      await page.goto(`${MOODLE_URL}/course/view.php?id=${setup.courseid}`);
      let t;
      for (let i = 0; i < 20; i++) {
        t = JSON.parse(php('read-tracks.php', [a.scormid, setup.userid]).trim().split('\n').pop());
        if (t.values['cmi.core.total_time'] || t.values['cmi.session_time']) break;
        await page.waitForTimeout(500);
      }
      const v = t.values;
      console.log('   Moodle lưu:', JSON.stringify(Object.fromEntries(Object.entries(v).filter(([k]) => !k.includes('suspend_data')))));
      console.log('   Sổ điểm:', t.gradebook);
      if (a.version === 'SCORM_1.2') {
        assert(v['cmi.core.lesson_status'] === 'passed', `lesson_status=${v['cmi.core.lesson_status']}`);
        assert(v['cmi.core.score.raw'] === '50', `score.raw=${v['cmi.core.score.raw']}`);
        // SCORM 1.2: session_time chỉ ghi (write-only); Moodle cộng dồn vào cmi.core.total_time.
        assert(/^\d{2,4}:\d{2}:\d{2}/.test(v['cmi.core.total_time'] || ''), 'Moodle chưa nhận session_time (total_time trống)');
        assert(v['cmi.interactions_0.result'] === 'correct' || v['cmi.interactions.0.result'] === 'correct', 'interaction 0');
        assert(v['cmi.interactions_1.result'] === 'wrong' || v['cmi.interactions.1.result'] === 'wrong', 'interaction 1');
      } else {
        assert(v['cmi.completion_status'] === 'completed', `completion_status=${v['cmi.completion_status']}`);
        assert(v['cmi.success_status'] === 'passed', `success_status=${v['cmi.success_status']}`);
        assert(v['cmi.score.scaled'] === '0.5', `score.scaled=${v['cmi.score.scaled']}`);
        assert(/^PT/.test(v['cmi.session_time'] || ''), 'thiếu session_time');
      }
      assert(Number(t.gradebook) === 50, `điểm sổ điểm = ${t.gradebook}`);
    });
  }

  await step('Không có lỗi JavaScript trên trang', async () => assert(errors.length === 0, errors.join('; ')));
  await browser.close();
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} bước đạt`);
  process.exit(failed ? 1 : 0);
})();
