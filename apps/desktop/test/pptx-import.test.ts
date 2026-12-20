import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { slideSchema } from '@edu/document-export';
import { convertToPdf, findSoffice, importPresentation, readPptx, structuralSlides, xmlText, PptxError } from '../electron/pptx-import.js';

const require = createRequire(import.meta.url);
const { makeLessonPptx } = require('../../../tests/fixtures/make-lesson-pptx.cjs') as { makeLessonPptx: () => Promise<Buffer> };
const dir = mkdtempSync(join(tmpdir(), 'edu-pptx-test-'));
const write = (name: string, data: Buffer) => {
  const p = join(dir, name);
  writeFileSync(p, data);
  return p;
};

describe('đọc tệp PowerPoint (.pptx)', () => {
  it('thứ tự slide, slide ẩn, tiêu đề, phụ đề, gạch đầu dòng, bảng, ghi chú, ảnh', async () => {
    const info = await readPptx(await makeLessonPptx());
    expect(info.totalSlides).toBe(4);
    const [s1, s2, s3, s4] = info.slides;
    expect(s1).toMatchObject({ number: 1, title: 'Hàm số bậc hai', subtitle: 'Toán 10 – Chương 3', isTitleSlide: true, hidden: false, body: '' });
    expect(s2!.title).toBe('Định nghĩa');
    expect(s2!.body).toBe('- Hàm số y = ax² + bx + c với a ≠ 0\n- Tập xác định: D = ℝ; ví dụ 0 < 1 & 2 > 1');
    expect(s2!.notes).toBe('Nhấn mạnh điều kiện a ≠ 0.');
    expect(s2!.isTitleSlide).toBe(false);
    expect(s3).toMatchObject({ hidden: true, title: 'Slide ẩn – đáp án bài kiểm tra' });
    expect(s4!.title).toBe('Đồ thị');
    expect(s4!.body).toBe('Parabol có trục đối xứng x = -b/2a\nx | -1 | 0 | 1\ny | 1 | 0 | 1');
    expect(s4!.notes).toBe('Vẽ bảng giá trị trước khi vẽ đồ thị.');
    expect(s4!.pictures).toHaveLength(1);
    expect(s4!.pictures[0]!.mime).toBe('image/png');
  });

  it('giải mã ký tự XML', () => {
    expect(xmlText('a &lt; b &amp;&amp; c &gt; d &quot;x&quot; &#273;&#x1EA1;')).toBe('a < b && c > d "x" đạ');
  });

  it('báo lỗi rõ: tệp có mật khẩu / .ppt cũ, tệp không phải PowerPoint, gói thiếu presentation.xml', async () => {
    await expect(readPptx(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).rejects.toThrow(/mật khẩu|\.ppt/);
    await expect(readPptx(Buffer.from('%PDF-1.7'))).rejects.toThrow(PptxError);
    const z = new JSZip();
    z.file('word/document.xml', '<w:document/>');
    await expect(readPptx(await z.generateAsync({ type: 'nodebuffer' }))).rejects.toThrow(/không phải bài PowerPoint/);
  });

  it('không có phần mềm chuyển đổi: dựng slide từ chữ + ảnh + ghi chú, bỏ slide ẩn, slide hợp lệ', async () => {
    const info = await readPptx(await makeLessonPptx());
    const saved: string[] = [];
    const slides = await structuralSlides(info, async (p) => {
      saved.push(p.mime);
      return 'pg:anh-1';
    });
    expect(slides.map((s) => s.layout)).toEqual(['title', 'content', 'image']);
    expect(saved).toEqual(['image/png']);
    const parsed = slides.map((s) => slideSchema.parse({ ...s, id: 'x' }));
    expect(parsed[0]).toMatchObject({ title: 'Hàm số bậc hai', subtitle: 'Toán 10 – Chương 3' });
    expect(parsed[1]!.notes).toBe('Nhấn mạnh điều kiện a ≠ 0.');
    expect(parsed[2]).toMatchObject({ imageId: 'pg:anh-1', title: 'Đồ thị' });
    expect(JSON.stringify(parsed)).not.toContain('Slide ẩn');
  });

  it('importPresentation không có phần mềm chuyển đổi → cách tự đọc tệp; .ppt cũ thì báo cần PowerPoint/LibreOffice', async () => {
    const file = write('Bài giảng hàm số.pptx', await makeLessonPptx());
    const r = await importPresentation(file, { converters: [], saveImage: async () => 'pg:x' });
    expect(r.kind).toBe('slides');
    if (r.kind !== 'slides') return;
    expect(r).toMatchObject({ method: 'text', fileName: 'Bài giảng hàm số.pptx', totalSlides: 4, hiddenSkipped: 1 });
    expect(r.slides).toHaveLength(3);
    const ppt = write('cu.ppt', Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512)]));
    await expect(importPresentation(ppt, { converters: [], saveImage: async () => 'pg:x' })).rejects.toThrow(/PowerPoint hoặc LibreOffice/);
  });

  it('PowerPoint chỉ dùng trên Windows: máy khác bỏ qua, ghi rõ lý do', async () => {
    const file = write('a.pptx', await makeLessonPptx());
    const r = await convertToPdf(file, ['powerpoint'], 'linux');
    expect(r).toMatchObject({ method: null, pdf: null, tried: [{ method: 'powerpoint', ok: false, detail: 'chỉ có trên Windows' }] });
  });

  it('tìm LibreOffice ở đường dẫn cài mặc định của Windows (không có thì null)', () => {
    expect(findSoffice({ PATH: '' }, 'win32')).toBeNull();
  });
});

const soffice = findSoffice();
describe.skipIf(!soffice)('chuyển PowerPoint → PDF bằng LibreOffice trên máy', () => {
  it('giữ hình thức (PDF), bỏ slide ẩn; chữ + ghi chú lấy từ tệp .pptx', async () => {
    const file = write('Bài giảng có dấu.pptx', await makeLessonPptx());
    const r = await importPresentation(file, { converters: ['libreoffice'], saveImage: async () => 'pg:x' });
    expect(r.kind).toBe('pdf');
    if (r.kind !== 'pdf') return;
    expect(r.method).toBe('libreoffice');
    expect(Buffer.from(r.data.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
    const pdf = write('out.pdf', Buffer.from(r.data));
    const pages = /Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf]).toString())?.[1];
    expect(Number(pages)).toBe(3);
    expect(r.slides?.filter((s) => !s.hidden).map((s) => s.title)).toEqual(['Hàm số bậc hai', 'Định nghĩa', 'Đồ thị']);
  }, 240_000);
});
