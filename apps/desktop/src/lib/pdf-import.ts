import { newSlideId, slideSchema, type Slide } from '@edu/document-export';
import { edu, local, type PresentationImport } from './bridge';

export const PDF_MAX_PAGES = 200;

/**
 * Bài giảng có sẵn (PowerPoint lưu thành PDF, hoặc PDF bất kỳ) → mỗi trang một slide "ảnh toàn trang".
 * Trang được vẽ thành ảnh JPEG khung 1920×1080 (giữ đúng hình thức bài giảng gốc); chữ của trang được trích ra
 * và lưu kèm slide (không hiển thị) để AI tạo câu hỏi từ nội dung slide.
 */
export async function pdfToSlides(data: Uint8Array, onProgress: (done: number, total: number) => void): Promise<{ slides: Slide[]; pages: number; truncated: boolean }> {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(data);
  const total = Math.min(pdf.numPages, PDF_MAX_PAGES);
  const slides: Slide[] = [];
  onProgress(0, total);
  for (let p = 1; p <= total; p++) {
    const page = await pdf.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(1920 / base.width, 1080 / base.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport, background: '#ffffff' } as Parameters<typeof page.render>[0]).promise;
    const imageId = await local(edu().decks.savePageImage(canvas.toDataURL('image/jpeg', 0.86)));
    const tc = await page.getTextContent();
    const text = tc.items
      .map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : ''))
      .join('')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n')
      .trim();
    const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length > 2) ?? '';
    slides.push(
      slideSchema.parse({
        id: newSlideId(),
        layout: 'picture',
        title: (firstLine || `Trang ${p}`).slice(0, 120),
        imageId,
        body: text.slice(0, 5000),
      }),
    );
    page.cleanup();
    onProgress(p, total);
  }
  await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
  return { slides, pages: pdf.numPages, truncated: pdf.numPages > total };
}

const METHOD_LABEL = { powerpoint: 'Microsoft PowerPoint trên máy', libreoffice: 'LibreOffice trên máy' } as const;

/**
 * Bài giảng đã chọn (PowerPoint hoặc PDF) → slide của ứng dụng.
 * - PowerPoint đã chuyển sang PDF (bằng PowerPoint/LibreOffice): mỗi trang một slide ảnh giữ nguyên hình thức;
 *   tiêu đề, chữ (cho AI) và ghi chú người trình bày lấy từ chính tệp .pptx.
 * - Máy không có phần mềm chuyển đổi: slide dựng từ chữ + ảnh + ghi chú của tệp (bố cục gốc không giữ được).
 * Trả kèm thông báo trung thực cho giáo viên về cách đã nhập.
 */
export async function presentationToSlides(
  imp: PresentationImport,
  onProgress: (done: number, total: number) => void,
): Promise<{ slides: Slide[]; notices: string[]; warn: boolean }> {
  const notices: string[] = [];
  if (imp.kind === 'slides') {
    const slides = imp.slides.map((s) => slideSchema.parse({ ...s, id: newSlideId() }));
    notices.push(
      `Máy chưa có Microsoft PowerPoint hoặc LibreOffice nên chỉ lấy được chữ, ảnh và ghi chú của ${slides.length} slide — bố cục, màu nền, hiệu ứng của bài gốc không giữ được. ` +
        'Để giữ nguyên hình thức: cài LibreOffice (miễn phí, libreoffice.org) hoặc dùng máy có PowerPoint rồi nhập lại.',
    );
    if (imp.hiddenSkipped) notices.push(`Đã bỏ qua ${imp.hiddenSkipped} slide đang ẩn.`);
    if (imp.truncated) notices.push(`Bài có ${imp.totalSlides} slide; đã nhập ${PDF_MAX_PAGES} slide đầu.`);
    return { slides, notices, warn: true };
  }
  const r = await pdfToSlides(imp.data, onProgress);
  if (imp.method === 'pdf') {
    if (r.truncated) notices.push(`PDF có ${r.pages} trang; đã nhập ${r.slides.length} trang đầu.`);
    return { slides: r.slides, notices, warn: r.truncated };
  }
  let warn = false;
  const info = imp.slides ?? [];
  const visible = info.filter((s) => !s.hidden);
  // PDF xuất ra thường bỏ slide ẩn; nếu số trang khớp với cách nào thì ghép theo cách đó.
  const map = r.pages === visible.length ? visible : r.pages === info.length ? info : null;
  const slides = r.slides.map((s, i) => {
    const m = map?.[i];
    if (!m) return s;
    const text = [m.subtitle, m.body].filter(Boolean).join('\n');
    return slideSchema.parse({ ...s, title: (m.title || s.title).slice(0, 300), body: text || s.body, notes: m.notes });
  });
  notices.push(`Đã nhập ${slides.length} slide bằng ${METHOD_LABEL[imp.method]} — giữ nguyên hình thức bài gốc (hiệu ứng động, video và âm thanh không chuyển sang được).`);
  if (map && map === visible && info.length > visible.length) notices.push(`Đã bỏ qua ${info.length - visible.length} slide đang ẩn.`);
  if (imp.slides && !map) {
    warn = true;
    notices.push('Không ghép được chữ và ghi chú của tệp PowerPoint với từng trang (số trang khác số slide): chữ trên slide lấy từ trang PDF, chưa có ghi chú.');
  }
  if (r.truncated || imp.truncated) {
    warn = true;
    notices.push(`Bài quá dài: đã nhập ${r.slides.length} slide đầu.`);
  }
  return { slides, notices, warn };
}
