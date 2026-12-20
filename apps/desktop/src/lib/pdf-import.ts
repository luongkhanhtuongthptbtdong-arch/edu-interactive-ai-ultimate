import { newSlideId, slideSchema, type Slide } from '@edu/document-export';
import { edu, local } from './bridge';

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
