// Chuyển tệp HTML tài liệu sang PDF bằng Chromium (Playwright), không cần mạng.
//   node scripts/html-to-pdf.cjs <vào.html> <ra.pdf>
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error('Cách dùng: node scripts/html-to-pdf.cjs <vào.html> <ra.pdf>');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route(/^https?:/, (r) => r.abort());
  await page.goto('file://' + path.resolve(input), { waitUntil: 'load' });
  await page.pdf({
    path: output, format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#6b7280">EDU INTERACTIVE AI ULTIMATE — trang <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
  });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
