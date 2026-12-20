// Tạo một bài PowerPoint (.pptx) thật để kiểm thử chức năng nhập PowerPoint (dùng pptxgenjs như phần xuất PPTX).
// 4 slide: tiêu đề (ctrTitle + subTitle), nội dung có gạch đầu dòng + ghi chú, slide ẨN, slide có ảnh + hộp chữ + bảng.
const path = require('node:path');
const zlib = require('node:zlib');

const DESKTOP = path.resolve(__dirname, '../../apps/desktop');
const PptxGenJS = require(require.resolve('pptxgenjs', { paths: [DESKTOP] }));
const JSZip = require(require.resolve('jszip', { paths: [DESKTOP] }));

/** Ảnh PNG một màu (RGB) w×h — đủ để kiểm tra ảnh được giữ lại. */
function solidPng(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function makeLessonPptx() {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9';
  pres.defineSlideMaster({
    title: 'BAI',
    background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: 0, y: 0, w: '100%', h: 0.9, fill: { color: '0B1F3A' } } },
      { placeholder: { options: { name: 'tieude', type: 'title', x: 0.5, y: 0.1, w: 9, h: 0.7, color: 'FFFFFF', fontSize: 28 }, text: '' } },
      { placeholder: { options: { name: 'noidung', type: 'body', x: 0.5, y: 1.2, w: 9, h: 3.8, fontSize: 22 }, text: '' } },
    ],
  });
  const s1 = pres.addSlide({ masterName: 'BAI' });
  s1.addText('Hàm số bậc hai', { placeholder: 'tieude' });
  s1.addText('Toán 10 – Chương 3', { placeholder: 'noidung' });

  const s2 = pres.addSlide({ masterName: 'BAI' });
  s2.addText('Định nghĩa', { placeholder: 'tieude' });
  s2.addText(
    [
      { text: 'Hàm số y = ax² + bx + c với a ≠ 0', options: { bullet: true, breakLine: true } },
      { text: 'Tập xác định: D = ℝ; ví dụ 0 < 1 & 2 > 1', options: { bullet: true } },
    ],
    { placeholder: 'noidung' },
  );
  s2.addNotes('Nhấn mạnh điều kiện a ≠ 0.');

  const s3 = pres.addSlide({ masterName: 'BAI' });
  s3.hidden = true;
  s3.addText('Slide ẩn – đáp án bài kiểm tra', { placeholder: 'tieude' });

  const s4 = pres.addSlide({ masterName: 'BAI' });
  s4.addText('Đồ thị', { placeholder: 'tieude' });
  s4.addImage({ data: 'image/png;base64,' + solidPng(320, 180, [242, 183, 5]).toString('base64'), x: 0.5, y: 1.1, w: 4, h: 2.25 });
  s4.addText('Parabol có trục đối xứng x = -b/2a', { x: 5, y: 1.2, w: 4.5, h: 1, fontSize: 18 });
  s4.addTable(
    [
      [{ text: 'x' }, { text: '-1' }, { text: '0' }, { text: '1' }],
      [{ text: 'y' }, { text: '1' }, { text: '0' }, { text: '1' }],
    ],
    { x: 5, y: 3.6, w: 4.5, fontSize: 14 },
  );
  s4.addNotes('Vẽ bảng giá trị trước khi vẽ đồ thị.');

  const buf = await pres.write({ outputType: 'nodebuffer' });
  // Slide 1 là slide tiêu đề như PowerPoint tạo: khung tiêu đề giữa (ctrTitle) + phụ đề (subTitle).
  const zip = await JSZip.loadAsync(buf);
  const p1 = 'ppt/slides/slide1.xml';
  const x1 = (await zip.file(p1).async('string')).replace(/(<p:ph\b[^>]*\stype=")title"/, '$1ctrTitle"').replace(/(<p:ph\b[^>]*\stype=")body"/, '$1subTitle"');
  zip.file(p1, x1);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { makeLessonPptx, solidPng };
