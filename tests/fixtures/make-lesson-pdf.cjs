/**
 * Tạo tệp PDF bài giảng mẫu (3 trang 16:9, có chữ và hình) để kiểm thử "Nhập bài giảng PDF".
 * Mô phỏng bài PowerPoint đã lưu thành PDF. Chữ dùng phông chuẩn Helvetica (không dấu) để không phụ thuộc phông nhúng.
 */
function makeLessonPdf(pages) {
  const objs = [];
  const add = (s) => objs.push(s) && objs.length;
  const catalog = add('');
  const pagesObj = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (const pg of pages) {
    const ops = [
      `${pg.color.join(' ')} rg 0 470 960 70 re f`, // thanh tiêu đề màu
      '0.95 0.75 0.1 rg 60 60 200 120 re f', // khối màu vàng
      'BT /F1 34 Tf 1 1 1 rg 40 492 Td (' + pg.title + ') Tj ET',
      ...pg.lines.map((l, i) => `BT /F1 26 Tf 0 0 0 rg 60 ${400 - i * 44} Td (${l}) Tj ET`),
    ].join('\n');
    const content = add(`<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 960 540] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const LESSON = [
  { title: 'Ham so bac hai', color: [0.04, 0.12, 0.23], lines: ['Lop 10 - Chuong 3', 'Ham so y = ax^2 + bx + c voi a khac 0'] },
  { title: 'Do thi la parabol', color: [0.1, 0.25, 0.47], lines: ['Dinh I(-b/2a ; -D/4a)', 'Truc doi xung x = -b/2a', 'a > 0: be lom quay len tren'] },
  { title: 'Vi du', color: [0.1, 0.4, 0.3], lines: ['y = x^2 - 4x + 3', 'Dinh I(2 ; -1)'] },
];

module.exports = { makeLessonPdf, LESSON };
if (require.main === module) require('node:fs').writeFileSync(process.argv[2] ?? 'bai-giang.pdf', makeLessonPdf(LESSON));
