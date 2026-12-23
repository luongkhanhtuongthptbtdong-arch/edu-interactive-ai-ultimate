import PptxGenJS from 'pptxgenjs';
import { activityAnswerNotes, activityOptionText, parseBody, PX_TO_IN, PX_TO_PT, THEME_COLORS, type Deck, type Slide, type SlideElement } from '@edu/document-export';

/**
 * Xuất bài trình chiếu ra PowerPoint (.pptx).
 * - Bố cục lấy từ chính HTML xem trước (đo bằng Chromium) ⇒ bản PowerPoint khớp bản xem trước.
 * - Tiêu đề, đoạn chữ, gạch đầu dòng, phương án không có công thức ⇒ hộp chữ PowerPoint (sửa được).
 * - Đoạn có công thức ⇒ ảnh PNG (độ phân giải gấp đôi); mã LaTeX gốc ghi trong ghi chú người trình bày để sửa lại.
 *   (PowerPoint không có API công khai để chèn phương trình chỉnh sửa được qua tệp do thư viện này tạo.)
 */

export interface MeasuredBox {
  k: string;
  kind: string | null;
  math: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  fontPx: number;
  color: string;
  bold: boolean;
  align: string;
  /** Hộp sát nội dung (vùng có công thức): ảnh công thức đặt và chụp theo hộp này. */
  tight?: { x: number; y: number; w: number; h: number };
  /** Ảnh PNG của vùng (chỉ khi math = true). */
  png?: Uint8Array;
}

/** Đo các phần tử data-k của một slide (HTML 1920×1080) và chụp ảnh các vùng có công thức. */
export type SlideMeasurer = (html: string) => Promise<MeasuredBox[]>;
export interface SlideImage { data: string; widthPx: number; heightPx: number }

const LETTERS = 'ABCDEF';

/** "rgb(30, 41, 59)" → "1E293B" */
export function cssColorToHex(c: string, fallback = '000000'): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  if (!m) return fallback;
  return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const stripMath = (s: string) => s.replace(/\$\$?([^$]+)\$\$?/g, '$1');

/** Chữ gốc của phần tử theo khóa data-k. */
function textFor(slide: Slide, k: string, number: string): string | null {
  if (k === 'title') return slide.title;
  if (k === 'sub') return slide.subtitle;
  if (k === 'cap') return slide.imageCaption;
  if (k === 'foot') return number;
  if (k === 'q0') return slide.layout === 'activity' ? (slide.activity?.stem ?? '') : (slide.quiz?.question ?? '');
  const m = /^([bco])(\d+)$/.exec(k);
  if (!m) return null;
  const i = Number(m[2]);
  if (m[1] === 'o' && slide.layout === 'activity') return activityOptionText(slide.activity, i);
  if (m[1] === 'o') return slide.quiz?.options[i] !== undefined ? `${LETTERS[i]}. ${slide.quiz.options[i]}` : null;
  const blocks = parseBody(m[1] === 'b' ? slide.body : slide.body2);
  return blocks[i]?.text ?? null;
}

const inch = (px: number) => Math.round(px * PX_TO_IN * 1000) / 1000;

export async function buildPptx(
  deck: Deck,
  renderSlide: (slide: Slide, index: number) => string,
  measure: SlideMeasurer,
  /** Ảnh theo id (ảnh bố cục của slide hoặc ảnh đặt tự do). */
  imageOf: (id: string) => Promise<SlideImage | null>,
): Promise<{ data: Uint8Array; mathImages: number; warnings: string[] }> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13,333 × 7,5 in
  pptx.title = deck.title;
  pptx.subject = deck.subject;
  pptx.author = 'EDU INTERACTIVE AI ULTIMATE';
  pptx.company = 'EDU INTERACTIVE';
  const th = THEME_COLORS[deck.theme];
  let mathImages = 0;
  const warnings: string[] = [];

  for (const [i, slide] of deck.slides.entries()) {
    const s = pptx.addSlide();
    s.background = { color: slide.layout === 'picture' ? '000000' : th.bg };
    const boxes = await measure(renderSlide(slide, i));
    const notes: string[] = slide.notes ? [slide.notes] : [];
    const latex: string[] = [];
    // Thanh màu trên cùng và gạch dưới tiêu đề (hình vẽ gốc PowerPoint)
    if (slide.layout !== 'picture') s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: inch(16), fill: { color: th.accent }, line: { color: th.accent, width: 0 } });
    const title = boxes.find((b) => b.k === 'title');
    if (title && slide.layout !== 'title' && slide.layout !== 'section')
      s.addShape(pptx.ShapeType.rect, { x: inch(96), y: inch(184), w: inch(160), h: inch(8), fill: { color: th.accent }, line: { color: th.accent, width: 0 } });
    if (title && (slide.layout === 'title' || slide.layout === 'section'))
      s.addShape(pptx.ShapeType.rect, { x: inch(880), y: inch(title.y + title.h + 30), w: inch(160), h: inch(8), fill: { color: th.accent }, line: { color: th.accent, width: 0 } });

    for (const b of boxes) {
      const em = /^e(\d+)$/.exec(b.k);
      if (em) {
        const el = slide.elements[Number(em[1])];
        if (el) {
          const r = await addElement(pptx, s, el, b, th, imageOf);
          if (r.math) {
            mathImages++;
            latex.push(el.text);
          }
          if (r.warning) warnings.push(`Slide ${i + 1}: ${r.warning}`);
        }
        continue;
      }
      if (b.k === 'img') {
        const img = slide.imageId ? await imageOf(slide.imageId) : null;
        if (img && slide.layout === 'picture') {
          // Ảnh toàn trang: giữ tỉ lệ, căn giữa trong khung 16:9.
          const k = Math.min(1920 / img.widthPx, 1080 / img.heightPx);
          const w = img.widthPx * k, h = img.heightPx * k;
          s.addImage({ data: img.data, x: inch((1920 - w) / 2), y: inch((1080 - h) / 2), w: inch(w), h: inch(h), altText: slide.title || 'Trang trình chiếu' });
        } else if (img) s.addImage({ data: img.data, x: inch(b.x), y: inch(b.y), w: inch(b.w), h: inch(b.h), altText: slide.imageCaption || slide.title || 'Hình' });
        else warnings.push(`Slide ${i + 1}: không tải được ảnh.`);
        continue;
      }
      const raw = textFor(slide, b.k, `${i + 1} / ${deck.slides.length}`);
      if (raw === null) continue;
      const isOpt = b.k.startsWith('o');
      if (isOpt) {
        // Khung phương án là hình chữ nhật bo góc gốc PowerPoint; chữ hoặc ảnh công thức nằm trong.
        s.addShape(pptx.ShapeType.roundRect, { x: inch(b.x), y: inch(b.y), w: inch(b.w), h: inch(b.h), rectRadius: 0.12, fill: { color: th.bg }, line: { color: deck.theme === 'navy' ? '334A6B' : 'CBD5E1', width: 2 } });
      }
      if (b.math && b.png) {
        mathImages++;
        latex.push(raw);
        const r = b.tight ?? b;
        s.addImage({ data: `data:image/png;base64,${Buffer.from(b.png).toString('base64')}`, x: inch(r.x), y: inch(r.y), w: inch(r.w), h: inch(r.h), altText: stripMath(raw) });
        continue;
      }
      const bullet = b.kind === 'bullet';
      s.addText(raw, {
        x: inch(b.x),
        y: inch(b.y),
        w: inch(b.w * 1.03),
        h: inch(Math.max(b.h, b.fontPx * 1.3)),
        // lề hộp chữ (pt) theo thứ tự [trái, phải, dưới, trên]; khớp padding 28px/22px của phương án
        margin: isOpt ? [28 * PX_TO_PT, 28 * PX_TO_PT, 22 * PX_TO_PT, 22 * PX_TO_PT] : 0,
        fontFace: 'Arial',
        fontSize: Math.round(b.fontPx * PX_TO_PT * 10) / 10,
        color: cssColorToHex(b.color, th.text),
        bold: b.bold,
        align: b.align === 'center' ? 'center' : b.align === 'right' ? 'right' : 'left',
        valign: isOpt ? 'middle' : 'top',
        bullet: bullet ? { indent: 48 * PX_TO_PT } : false,
        fit: 'none',
        wrap: true,
        lineSpacingMultiple: 1.15,
        lang: 'vi-VN',
      });
    }
    if (slide.layout === 'quiz' && slide.quiz) notes.push(`Đáp án: ${LETTERS[slide.quiz.answerIndex] ?? '?'}`);
    // Đáp án lấy từ hoạt động hiện tại (không dựa vào ghi chú lúc tạo slide, có thể đã cũ).
    if (slide.layout === 'activity' && slide.activity) {
      for (const n of activityAnswerNotes(slide.activity)) if (!notes.some((x) => x.includes(n))) notes.push(n);
    }
    if (latex.length) notes.push(`Công thức trên slide là ảnh; mã LaTeX để sửa lại:\n${latex.map((l) => `• ${l}`).join('\n')}`);
    if (notes.length) s.addNotes(notes.join('\n\n'));
  }
  const buf = (await pptx.write({ outputType: 'nodebuffer', compression: true })) as Buffer;
  return { data: new Uint8Array(buf), mathImages, warnings };
}

const SHAPE_MAP: Record<SlideElement['shape'], string> = {
  rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', arrow: 'rightArrow', star: 'star5', line: 'line',
};

/**
 * Phần tử đặt tự do → đối tượng gốc PowerPoint (hộp chữ, hình, ảnh) theo đúng toạ độ trong trình soạn.
 * Chữ có công thức → ảnh PNG đã chụp (mã LaTeX đưa vào ghi chú), giống phần nội dung theo bố cục.
 */
async function addElement(
  pptx: PptxGenJS,
  s: PptxGenJS.Slide,
  e: SlideElement,
  b: MeasuredBox,
  th: (typeof THEME_COLORS)[keyof typeof THEME_COLORS],
  imageOf: (id: string) => Promise<SlideImage | null>,
): Promise<{ math: boolean; warning?: string }> {
  const box = { x: inch(e.x), y: inch(e.y), w: inch(e.w), h: inch(e.h) };
  if (e.kind === 'image') {
    const img = e.imageId ? await imageOf(e.imageId) : null;
    if (!img) return { math: false, warning: 'không tải được một ảnh.' };
    // object-fit: contain — giữ tỉ lệ trong khung.
    const k = Math.min(e.w / img.widthPx, e.h / img.heightPx);
    const w = img.widthPx * k, h = img.heightPx * k;
    s.addImage({ data: img.data, x: inch(e.x + (e.w - w) / 2), y: inch(e.y + (e.h - h) / 2), w: inch(w), h: inch(h), altText: 'Hình' });
    return { math: false };
  }
  const textOpts = {
    fontFace: 'Arial',
    fontSize: Math.round(e.fontSize * PX_TO_PT * 10) / 10,
    color: e.color || (e.kind === 'shape' && e.fill ? 'FFFFFF' : th.text),
    bold: e.bold,
    italic: e.italic,
    underline: e.underline ? { style: 'sng' as const } : undefined,
    align: e.align,
    valign: e.valign,
    fit: 'none' as const,
    wrap: true,
    lineSpacingMultiple: 1.15,
    lang: 'vi-VN',
  };
  const runs = (text: string) =>
    text.split('\n').map((l, idx, all) => {
      const bullet = /^\s*[-•]\s+/.test(l);
      return { text: bullet ? l.replace(/^\s*[-•]\s+/, '') : l, options: { bullet: bullet ? { indent: e.fontSize * 0.6 } : false, breakLine: idx < all.length - 1 } };
    });
  const math = !!(b.math && b.png);
  if (e.kind === 'shape') {
    const line = e.stroke && e.strokeWidth > 0 ? { color: e.stroke, width: e.strokeWidth * PX_TO_PT } : { type: 'none' as const };
    if (e.shape === 'line') {
      s.addShape(pptx.ShapeType.line, { x: box.x, y: box.y, w: box.w, h: 0, line: { color: e.stroke || e.fill || th.text, width: Math.max(e.strokeWidth || 4, 2) * PX_TO_PT } });
      return { math: false };
    }
    const shapeOpts = { ...box, fill: e.fill ? { color: e.fill } : { type: 'none' as const }, line, ...(e.shape === 'roundRect' ? { rectRadius: 0.2 } : {}) };
    const type = SHAPE_MAP[e.shape] as PptxGenJS.ShapeType;
    if (e.text && !math) s.addText(runs(e.text), { ...shapeOpts, ...textOpts, shape: type, margin: [20 * PX_TO_PT, 20 * PX_TO_PT, 12 * PX_TO_PT, 12 * PX_TO_PT] });
    else s.addShape(type, shapeOpts);
  } else if (!math) {
    s.addText(runs(e.text), {
      ...box,
      ...textOpts,
      margin: e.fill ? [20 * PX_TO_PT, 20 * PX_TO_PT, 12 * PX_TO_PT, 12 * PX_TO_PT] : 0,
      fill: e.fill ? { color: e.fill } : undefined,
      line: e.stroke && e.strokeWidth > 0 ? { color: e.stroke, width: e.strokeWidth * PX_TO_PT } : undefined,
    });
    return { math: false };
  } else if (e.fill || (e.stroke && e.strokeWidth > 0)) {
    s.addShape(pptx.ShapeType.rect, { ...box, fill: e.fill ? { color: e.fill } : { type: 'none' }, line: e.stroke && e.strokeWidth > 0 ? { color: e.stroke, width: e.strokeWidth * PX_TO_PT } : { type: 'none' } });
  }
  if (math) {
    const r = b.tight ?? b;
    s.addImage({ data: `data:image/png;base64,${Buffer.from(b.png!).toString('base64')}`, x: inch(r.x), y: inch(r.y), w: inch(r.w), h: inch(r.h), altText: stripMath(e.text) });
  }
  return { math };
}

/** Mã chạy trong cửa sổ đo: trả về hộp của mọi phần tử data-k (toạ độ tương đối với slide). */
export const MEASURE_JS = `(() => {
  const root = document.querySelector('.edu-slide');
  const sr = root.getBoundingClientRect();
  return [...root.querySelectorAll('[data-k]')].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const fw = cs.fontWeight === 'bold' ? 700 : Number(cs.fontWeight) || 400;
    let tight;
    if (el.dataset.math === '1') {
      const range = document.createRange();
      range.selectNodeContents(el);
      const t = range.getBoundingClientRect();
      const pad = 6;
      tight = { x: Math.max(0, t.left - sr.left - pad), y: Math.max(0, t.top - sr.top - pad), w: t.width + 2 * pad, h: t.height + 2 * pad };
    }
    return { k: el.dataset.k, kind: el.dataset.kind || null, math: el.dataset.math === '1', x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height,
      fontPx: parseFloat(cs.fontSize), color: cs.color, bold: fw >= 600, align: cs.textAlign, tight };
  });
})()`;
