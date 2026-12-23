import katex from 'katex';
import { liveItemSchema, type AiDeck, type LessonPlan, type LiveItem, type Question } from '@edu/ai-engine';
import { z } from 'zod';
import { esc } from './xml.js';

/**
 * Bài trình chiếu: mô hình dữ liệu + dựng HTML một slide (khung 1920×1080). Cùng một HTML dùng cho xem trước,
 * trình chiếu trong ứng dụng, đo bố cục khi xuất PowerPoint và in PDF — nên bản xuất khớp với bản xem trước.
 */

export const SLIDE_LAYOUTS = ['title', 'section', 'content', 'two_column', 'image', 'quiz', 'activity', 'picture', 'blank'] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];
export const SLIDE_LAYOUT_LABELS: Record<SlideLayout, string> = {
  title: 'Trang tiêu đề',
  section: 'Tiêu đề mục',
  content: 'Nội dung',
  two_column: 'Hai cột',
  image: 'Hình ảnh + nội dung',
  quiz: 'Câu hỏi trắc nghiệm',
  activity: 'Hoạt động tương tác',
  picture: 'Ảnh toàn trang (trang PDF)',
  blank: 'Trống (tự thiết kế)',
};
/** Slide học sinh trả lời trên điện thoại khi trình chiếu kèm lớp học. */
export const isInteractiveSlide = (s: Pick<Slide, 'layout' | 'quiz' | 'activity'>) => (s.layout === 'quiz' && !!s.quiz) || (s.layout === 'activity' && !!s.activity);
export const SLIDE_THEMES = ['light', 'navy'] as const;
export type SlideTheme = (typeof SLIDE_THEMES)[number];

export const quizSchema = z.object({
  question: z.string().max(2000),
  options: z.array(z.string().max(500)).min(2).max(6),
  answerIndex: z.number().int().min(0).max(5),
});

/** Hình vẽ sẵn (giống Chèn → Hình trong PowerPoint). */
export const SHAPES = ['rect', 'roundRect', 'ellipse', 'triangle', 'arrow', 'star', 'line'] as const;
export type ShapeKind = (typeof SHAPES)[number];
export const SHAPE_LABELS: Record<ShapeKind, string> = {
  rect: 'Hình chữ nhật', roundRect: 'Chữ nhật bo góc', ellipse: 'Hình tròn/elip', triangle: 'Tam giác', arrow: 'Mũi tên', star: 'Ngôi sao', line: 'Đường kẻ',
};
const hex = z.string().regex(/^([0-9A-Fa-f]{6})?$/, 'Màu dạng RRGGBB').default('');
/**
 * Phần tử đặt tự do trên slide (hộp chữ, ảnh, hình) — toạ độ theo khung 1920×1080, kéo/thả và đổi cỡ trong trình soạn.
 * Vẽ phía trên nội dung theo bố cục; thứ tự trong mảng là thứ tự lớp (phần tử sau nằm trên).
 */
export const slideElementSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(['text', 'image', 'shape']),
  x: z.number().min(-1920).max(3840),
  y: z.number().min(-1080).max(2160),
  w: z.number().min(4).max(3840),
  h: z.number().min(2).max(2160),
  /** Chữ (hộp chữ, chữ trong hình): mỗi dòng một đoạn, "- " đầu dòng = gạch đầu dòng, $...$ = công thức. */
  text: z.string().max(5000).default(''),
  fontSize: z.number().int().min(8).max(240).default(40),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  underline: z.boolean().default(false),
  /** Rỗng = màu chữ của giao diện. */
  color: hex,
  align: z.enum(['left', 'center', 'right']).default('left'),
  valign: z.enum(['top', 'middle', 'bottom']).default('top'),
  /** Màu nền (rỗng = trong suốt). */
  fill: hex,
  /** Màu viền (rỗng = không viền). */
  stroke: hex,
  strokeWidth: z.number().min(0).max(40).default(0),
  shape: z.enum(SHAPES).default('rect'),
  imageId: z.string().max(64).nullable().default(null),
});
export type SlideElement = z.output<typeof slideElementSchema>;

export const slideSchema = z.object({
  id: z.string().min(1).max(64),
  layout: z.enum(SLIDE_LAYOUTS),
  title: z.string().max(300).default(''),
  /** title/section: dòng phụ; content/image: không dùng. */
  subtitle: z.string().max(500).default(''),
  /** Nội dung: mỗi dòng một đoạn; "- " đầu dòng = gạch đầu dòng; dòng chỉ gồm $$...$$ = công thức khối; $...$ trong dòng. */
  body: z.string().max(5000).default(''),
  /** Cột phải (two_column). */
  body2: z.string().max(5000).default(''),
  /** Ảnh từ thư viện học liệu (layout image). */
  imageId: z.string().max(64).nullable().default(null),
  imageCaption: z.string().max(300).default(''),
  quiz: quizSchema.nullable().default(null),
  /** Hoạt động tương tác (layout activity): câu hỏi có đáp án hoặc khảo sát (bình chọn, đám mây từ, trả lời mở). */
  activity: liveItemSchema.nullable().default(null),
  notes: z.string().max(10000).default(''),
  /** Hộp chữ / ảnh / hình đặt tự do (giống PowerPoint). */
  elements: z.array(slideElementSchema).max(100).default([]),
});
export type Slide = z.output<typeof slideSchema>;

/** Mọi ảnh một slide cần (ảnh theo bố cục + ảnh đặt tự do), không trùng. */
export function slideImageIds(slide: Pick<Slide, 'layout' | 'imageId' | 'elements'>): string[] {
  const ids = new Set<string>();
  if ((slide.layout === 'image' || slide.layout === 'picture') && slide.imageId) ids.add(slide.imageId);
  for (const e of slide.elements ?? []) if (e.kind === 'image' && e.imageId) ids.add(e.imageId);
  return [...ids];
}

export const deckSchema = z.object({
  title: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(80).default(''),
  grade: z.number().int().min(1).max(12).nullable().default(null),
  theme: z.enum(SLIDE_THEMES).default('light'),
  slides: z.array(slideSchema).min(1).max(300),
});
export type Deck = z.output<typeof deckSchema>;

export const SLIDE_W = 1920;
export const SLIDE_H = 1080;
/** 1 px khung slide = 0,5 pt trên slide 13,333 × 7,5 in (16:9). */
export const PX_TO_PT = 0.5;
export const PX_TO_IN = 13.333 / SLIDE_W;

export const THEME_COLORS: Record<SlideTheme, { bg: string; text: string; title: string; accent: string; bar: string; muted: string }> = {
  light: { bg: 'FFFFFF', text: '1E293B', title: '0B1F3A', accent: 'D4A017', bar: '0B1F3A', muted: '64748B' },
  navy: { bg: '0B1F3A', text: 'F1F5F9', title: 'FFFFFF', accent: 'E0B43A', bar: '07152A', muted: 'A8B6CC' },
};

/** CSS khung slide (đặt trong tài liệu có CSS KaTeX). Phông Arial để khớp hộp chữ PowerPoint. */
export const SLIDE_CSS = `
.edu-slide{position:relative;width:${SLIDE_W}px;height:${SLIDE_H}px;overflow:hidden;font-family:Arial,"Liberation Sans",Helvetica,sans-serif;box-sizing:border-box}
.edu-slide *{box-sizing:border-box}
.edu-slide.t-light{background:#FFFFFF;color:#1E293B}
.edu-slide.t-navy{background:#0B1F3A;color:#F1F5F9}
.edu-slide .bar{position:absolute;left:0;top:0;width:${SLIDE_W}px;height:16px;background:#D4A017}
.edu-slide.t-navy .bar{background:#E0B43A}
.edu-slide .foot{position:absolute;left:96px;right:96px;bottom:36px;height:36px;display:flex;justify-content:space-between;font-size:24px;color:#64748B}
.edu-slide.t-navy .foot{color:#A8B6CC}
.edu-slide h1{position:absolute;left:96px;top:72px;width:1728px;margin:0;font-size:60px;line-height:1.15;font-weight:bold;color:#0B1F3A}
.edu-slide.t-navy h1{color:#FFFFFF}
.edu-slide .rule{position:absolute;left:96px;top:184px;width:160px;height:8px;background:#D4A017}
.edu-slide.t-navy .rule{background:#E0B43A}
.edu-slide .body{position:absolute;left:96px;top:232px;width:1728px;font-size:40px;line-height:1.3}
.edu-slide .body.col1{width:828px}
.edu-slide .body.col2{left:996px;width:828px}
.edu-slide .blk{margin:0 0 22px;position:relative}
.edu-slide .blk.bullet{padding-left:48px}
.edu-slide .blk.bullet::before{content:"";position:absolute;left:8px;top:0.5em;width:14px;height:14px;border-radius:50%;background:#D4A017;transform:translateY(-50%)}
.edu-slide .blk.display{text-align:center}
.edu-slide.l-title h1,.edu-slide.l-section h1{top:380px;text-align:center;font-size:80px}
.edu-slide.l-section h1{top:420px}
.edu-slide.l-title .rule,.edu-slide.l-section .rule{left:880px;top:auto;bottom:430px}
.edu-slide.l-section .rule{bottom:390px}
.edu-slide .sub{position:absolute;left:96px;top:690px;width:1728px;text-align:center;font-size:40px;color:#64748B}
.edu-slide.t-navy .sub{color:#A8B6CC}
.edu-slide.l-section .sub{top:700px}
.edu-slide .imgbox{position:absolute;left:96px;top:232px;width:1000px;height:700px;display:flex;flex-direction:column;align-items:center;justify-content:center}
.edu-slide .imgbox img{max-width:1000px;max-height:640px;object-fit:contain}
.edu-slide .imgbox .cap{font-size:28px;color:#64748B;margin-top:12px;text-align:center}
.edu-slide .imgbox .noimg{width:1000px;height:640px;border:4px dashed #CBD5E1;display:flex;align-items:center;justify-content:center;font-size:32px;color:#94A3B8}
.edu-slide.l-image .body{left:1144px;width:680px}
.edu-slide .opts{display:grid;grid-template-columns:1fr 1fr;gap:28px 40px;margin-top:36px}
.edu-slide .opt{border:4px solid #CBD5E1;border-radius:20px;padding:22px 28px;font-size:40px;line-height:1.25;display:flex;gap:20px;align-items:flex-start}
.edu-slide.t-navy .opt{border-color:#334A6B}
.edu-slide .opt .lt{font-weight:bold;color:#D4A017;min-width:44px}
.edu-slide .opt.correct.reveal{border-color:#16A34A;background:rgba(22,163,74,.14)}
.edu-slide .opts.one{grid-template-columns:1fr}
.edu-slide .opt .tf{margin-left:auto;font-weight:bold;white-space:nowrap}
.edu-slide .opt .tf.ok{color:#16A34A}
.edu-slide .opt .tf.no{color:#DC2626}
.edu-slide .hint{margin-top:44px;display:flex;align-items:center;justify-content:center;gap:24px;border:4px dashed #CBD5E1;border-radius:24px;padding:40px;font-size:40px;color:#64748B}
.edu-slide.t-navy .hint{border-color:#334A6B;color:#A8B6CC}
.edu-slide .ans{margin-top:36px;border:4px solid #16A34A;background:rgba(22,163,74,.14);border-radius:20px;padding:22px 28px;font-size:40px}
.edu-slide .phone{position:absolute;left:96px;bottom:36px;height:36px;font-size:24px;color:#64748B}
.edu-slide .pairs{display:grid;grid-template-columns:1fr 1fr;gap:16px 40px;margin-top:28px;font-size:36px}
.edu-slide.l-picture{background:#000}
.edu-slide.l-picture .bar{display:none}
.edu-slide .pic{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.edu-slide .pic img{width:${SLIDE_W}px;height:${SLIDE_H}px;object-fit:contain}
.edu-slide .pic .noimg{font-size:40px;color:#94A3B8}
.edu-slide .el{position:absolute;display:flex;flex-direction:column;overflow:visible;line-height:1.2;white-space:normal;word-wrap:break-word}
.edu-slide .el.v-middle{justify-content:center}
.edu-slide .el.v-bottom{justify-content:flex-end}
.edu-slide .el .ln{margin:0;min-height:1.2em}
.edu-slide .el .ln.bl{padding-left:1.1em;position:relative}
.edu-slide .el .ln.bl::before{content:"";position:absolute;left:.25em;top:.6em;width:.35em;height:.35em;border-radius:50%;background:currentColor;transform:translateY(-50%)}
.edu-slide .el-shape{padding:12px 20px}
.edu-slide .el-shape.s-ellipse{border-radius:50%}
.edu-slide .el-shape.s-roundRect{border-radius:28px}
.edu-slide .el-shape.s-triangle{clip-path:polygon(50% 0,100% 100%,0 100%)}
.edu-slide .el-shape.s-arrow{clip-path:polygon(0 30%,62% 30%,62% 0,100% 50%,62% 100%,62% 70%,0 70%)}
.edu-slide .el-shape.s-star{clip-path:polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)}
.edu-slide .el-img img{width:100%;height:100%;object-fit:contain;display:block}
.edu-slide .el-img .noimg{width:100%;height:100%;border:4px dashed #CBD5E1;display:flex;align-items:center;justify-content:center;font-size:28px;color:#94A3B8}
.edu-slide.l-blank .bar{display:none}
.edu-slide .ph{opacity:.35;font-style:italic}
.edu-slide .katex{font-size:1.05em}
.edu-slide .math-error{color:#DC2626;font-family:monospace}
`;

export interface SlideRenderOptions {
  /** Số thứ tự hiển thị ở chân slide. */
  number?: number;
  total?: number;
  /** URL ảnh (data: URL) cho layout image. */
  imageSrc?: string | null;
  /** Hiện đáp án câu hỏi trắc nghiệm. */
  reveal?: boolean;
  /** Ảnh theo id (ảnh đặt tự do trên slide; cũng dùng cho ảnh bố cục nếu không truyền imageSrc). */
  images?: ReadonlyMap<string, string>;
  /** Trình soạn: hiện chữ gợi ý mờ ở ô tiêu đề / nội dung còn trống (giống PowerPoint). Không dùng khi xuất. */
  placeholders?: boolean;
}

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
export const hasMath = (s: string) => /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/.test(s);

/** Chữ có công thức → HTML (chữ được thoát, công thức qua KaTeX; lỗi cú pháp hiện đỏ). */
export function mathTextHtml(text: string): string {
  let out = '';
  let last = 0;
  MATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MATH_RE.exec(text))) {
    out += esc(text.slice(last, m.index));
    const latex = (m[1] ?? m[2])!;
    try {
      out += katex.renderToString(latex, { displayMode: m[1] !== undefined, throwOnError: true, output: 'htmlAndMathml', strict: 'ignore', trust: false });
    } catch {
      out += `<span class="math-error">${esc(m[0])}</span>`;
    }
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

export interface BodyBlock {
  kind: 'para' | 'bullet' | 'display';
  text: string;
}
/** Tách nội dung thành các đoạn (bỏ dòng trống). */
export function parseBody(body: string): BodyBlock[] {
  return body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l): BodyBlock => {
      if (/^[-*•]\s+/.test(l)) return { kind: 'bullet', text: l.replace(/^[-*•]\s+/, '') };
      if (/^\$\$[\s\S]+\$\$$/.test(l)) return { kind: 'display', text: l };
      return { kind: 'para', text: l };
    });
}

const blocksHtml = (body: string, key: string) =>
  parseBody(body)
    .map((b, i) => `<div class="blk ${b.kind}" data-k="${key}${i}" data-kind="${b.kind}"${hasMath(b.text) ? ' data-math="1"' : ''}>${mathTextHtml(b.text)}</div>`)
    .join('');

const LETTERS = 'ABCDEF';

/** HTML một slide (phần tử .edu-slide 1920×1080). Các phần tử có data-k để đo vị trí khi xuất PowerPoint. */
export function slideHtml(slide: Slide, theme: SlideTheme, opts: SlideRenderOptions = {}): string {
  const cls = `edu-slide t-${theme} l-${slide.layout}`;
  const els = elementsHtml(slide.elements ?? [], theme, opts.images);
  const ph = { title: false, subtitle: false, body: false, body2: false };
  if (opts.placeholders) ({ slide } = withPlaceholders(slide, ph));
  if (opts.imageSrc === undefined && slide.imageId && opts.images) opts = { ...opts, imageSrc: opts.images.get(slide.imageId) ?? null };
  const title = slide.title ? `<h1 data-k="title"${ph.title ? ' class="ph"' : ''}${hasMath(slide.title) ? ' data-math="1"' : ''}>${mathTextHtml(slide.title)}</h1>` : '';
  const foot = opts.number && slide.layout !== 'blank' ? `<div class="foot" data-k="foot"><span></span><span>${opts.number}${opts.total ? ` / ${opts.total}` : ''}</span></div>` : '';
  let inner = '';
  switch (slide.layout) {
    case 'title':
    case 'section':
      inner = `${title}<div class="rule"></div>${slide.subtitle ? `<div class="sub${ph.subtitle ? ' ph' : ''}" data-k="sub"${hasMath(slide.subtitle) ? ' data-math="1"' : ''}>${mathTextHtml(slide.subtitle)}</div>` : ''}`;
      break;
    case 'content':
      inner = `${title}<div class="rule"></div><div class="body${ph.body ? ' ph' : ''}">${blocksHtml(slide.body, 'b')}</div>`;
      break;
    case 'two_column':
      inner = `${title}<div class="rule"></div><div class="body col1${ph.body ? ' ph' : ''}">${blocksHtml(slide.body, 'b')}</div><div class="body col2${ph.body2 ? ' ph' : ''}">${blocksHtml(slide.body2, 'c')}</div>`;
      break;
    case 'image': {
      const img = opts.imageSrc
        ? `<img data-k="img" src="${esc(opts.imageSrc)}" alt="${esc(slide.imageCaption || slide.title || 'Hình')}">`
        : `<div class="noimg">${slide.imageId ? 'Không tải được ảnh' : 'Chưa chọn ảnh'}</div>`;
      inner = `${title}<div class="rule"></div><div class="imgbox">${img}${slide.imageCaption ? `<div class="cap" data-k="cap">${mathTextHtml(slide.imageCaption)}</div>` : ''}</div><div class="body${ph.body ? ' ph' : ''}">${blocksHtml(slide.body, 'b')}</div>`;
      break;
    }
    case 'quiz': {
      const q = slide.quiz ?? { question: '', options: [], answerIndex: 0 };
      const opts2 = q.options
        .map(
          (o, i) =>
            `<div class="opt${i === q.answerIndex ? ' correct' : ''}${opts.reveal ? ' reveal' : ''}" data-k="o${i}"${hasMath(o) ? ' data-math="1"' : ''}><span class="lt">${LETTERS[i]}.</span><span>${mathTextHtml(o)}</span></div>`,
        )
        .join('');
      inner = `${title}<div class="rule"></div><div class="body"><div class="blk para" data-k="q0" data-kind="para"${hasMath(q.question) ? ' data-math="1"' : ''}>${mathTextHtml(q.question)}</div><div class="opts">${opts2}</div></div>`;
      break;
    }
    case 'activity':
      inner = `${title}<div class="rule"></div><div class="body">${activityHtml(slide.activity, !!opts.reveal)}</div>${slide.activity ? '<div class="phone">📱 Học sinh trả lời trên điện thoại</div>' : ''}`;
      break;
    case 'picture': {
      const img = opts.imageSrc
        ? `<img data-k="img" src="${esc(opts.imageSrc)}" alt="${esc(slide.title || 'Trang trình chiếu')}">`
        : `<div class="noimg">${slide.imageId ? 'Không tải được ảnh' : 'Chưa có ảnh'}</div>`;
      return `<div class="${cls}"><div class="pic">${img}</div>${els}</div>`;
    }
    case 'blank':
      inner = '';
      break;
  }
  return `<div class="${cls}"><div class="bar"></div>${inner}${foot}${els}</div>`;
}

const PH = {
  title: 'Bấm đúp để nhập tiêu đề',
  subtitle: 'Bấm đúp để nhập dòng phụ',
  body: 'Bấm đúp để nhập nội dung\n- Gạch đầu dòng bắt đầu bằng "- "\nCông thức: $x^2$',
};
/** Ô còn trống được điền chữ gợi ý; `ph` ghi lại ô nào là gợi ý để vẽ mờ. */
function withPlaceholders(s: Slide, ph: { title: boolean; subtitle: boolean; body: boolean; body2: boolean }): { slide: Slide } {
  const out = { ...s };
  if (s.layout !== 'picture' && s.layout !== 'blank' && !s.title.trim()) [out.title, ph.title] = [PH.title, true];
  if ((s.layout === 'title' || s.layout === 'section') && !s.subtitle.trim()) [out.subtitle, ph.subtitle] = [PH.subtitle, true];
  if ((s.layout === 'content' || s.layout === 'two_column' || s.layout === 'image') && !s.body.trim()) [out.body, ph.body] = [PH.body, true];
  if (s.layout === 'two_column' && !s.body2.trim()) [out.body2, ph.body2] = [PH.body, true];
  return { slide: out };
}

/** Chữ trong hộp chữ / hình: mỗi dòng một đoạn; "- " = gạch đầu dòng; $...$ = công thức. */
export function elementTextHtml(text: string): string {
  return text
    .split('\n')
    .map((l) => {
      const bullet = /^\s*[-•]\s+/.test(l);
      const t = bullet ? l.replace(/^\s*[-•]\s+/, '') : l;
      return `<p class="ln${bullet ? ' bl' : ''}">${t.trim() ? mathTextHtml(t) : '&#8203;'}</p>`;
    })
    .join('');
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;
function elementsHtml(els: readonly SlideElement[], theme: SlideTheme, images?: ReadonlyMap<string, string>): string {
  const th = THEME_COLORS[theme];
  return els
    .map((e, i) => {
      const pos = `left:${px(e.x)};top:${px(e.y)};width:${px(e.w)};height:${px(e.h)}`;
      if (e.kind === 'image') {
        const src = e.imageId ? images?.get(e.imageId) : undefined;
        const inner = src ? `<img src="${esc(src)}" alt="">` : `<div class="noimg">${e.imageId ? 'Đang tải ảnh…' : 'Chưa có ảnh'}</div>`;
        return `<div class="el el-img" data-k="e${i}" style="${pos}">${inner}</div>`;
      }
      const font = `font-size:${e.fontSize}px;color:#${e.color || (e.kind === 'shape' && e.fill ? 'FFFFFF' : th.text)};font-weight:${e.bold ? 'bold' : 'normal'};font-style:${e.italic ? 'italic' : 'normal'};text-decoration:${e.underline ? 'underline' : 'none'};text-align:${e.align}`;
      const math = hasMath(e.text) ? ' data-math="1"' : '';
      if (e.kind === 'shape') {
        if (e.shape === 'line') return `<div class="el el-shape s-line" data-k="e${i}" style="left:${px(e.x)};top:${px(e.y)};width:${px(e.w)};height:${px(Math.max(e.strokeWidth || 4, 2))};padding:0;background:#${e.stroke || e.fill || th.text}"></div>`;
        const fill = e.fill ? `background:#${e.fill};` : '';
        const border = e.stroke && e.strokeWidth > 0 && e.shape !== 'triangle' && e.shape !== 'arrow' && e.shape !== 'star' ? `border:${px(e.strokeWidth)} solid #${e.stroke};` : '';
        return `<div class="el el-shape s-${e.shape} v-${e.valign}" data-k="e${i}"${math} style="${pos};${fill}${border}${font}">${e.text ? elementTextHtml(e.text) : ''}</div>`;
      }
      const fill = e.fill ? `background:#${e.fill};padding:12px 20px;` : '';
      const border = e.stroke && e.strokeWidth > 0 ? `border:${px(e.strokeWidth)} solid #${e.stroke};` : '';
      return `<div class="el el-text v-${e.valign}" data-k="e${i}"${math} style="${pos};${fill}${border}${font}">${elementTextHtml(e.text)}</div>`;
    })
    .join('');
}

const mathAttr = (t: string) => (hasMath(t) ? ' data-math="1"' : '');

/** Chữ của ô phương án thứ i (data-k="o{i}") trong slide hoạt động — dùng chung cho HTML và PowerPoint. */
export function activityOptionText(a: LiveItem | null, i: number): string | null {
  if (!a) return null;
  if (a.type === 'mcq' || a.type === 'poll') return a.options[i] !== undefined ? `${LETTERS[i]}. ${a.options[i]}` : null;
  if (a.type === 'true_false') return a.statements[i] ? `${'abcdef'[i]}) ${a.statements[i]!.text}` : null;
  return null;
}

function activityHtml(a: LiveItem | null, reveal: boolean): string {
  if (!a) return '<div class="hint">Chưa chọn hoạt động</div>';
  const stem = `<div class="blk para" data-k="q0" data-kind="para"${mathAttr(a.stem)}>${mathTextHtml(a.stem)}</div>`;
  const opt = (i: number, cls: string, extra = '') => {
    const t = activityOptionText(a, i)!;
    const [lt, ...rest] = t.split(' ');
    const body = rest.join(' ');
    return `<div class="opt${cls}" data-k="o${i}"${mathAttr(body)}><span class="lt">${esc(lt!)}</span><span>${mathTextHtml(body)}</span>${extra}</div>`;
  };
  const hint = (icon: string, text: string) => `<div class="hint"><span>${icon}</span><span>${esc(text)}</span></div>`;
  switch (a.type) {
    case 'mcq':
      return stem + `<div class="opts">${a.options.map((_, i) => opt(i, `${i === a.answerIndex ? ' correct' : ''}${reveal ? ' reveal' : ''}`)).join('')}</div>`;
    case 'poll':
      return stem + `<div class="opts">${a.options.map((_, i) => opt(i, '')).join('')}</div>`;
    case 'true_false':
      return stem + `<div class="opts one">${a.statements.map((st, i) => opt(i, '', reveal ? `<span class="tf ${st.correct ? 'ok' : 'no'}">${st.correct ? 'Đúng' : 'Sai'}</span>` : '')).join('')}</div>`;
    case 'matching':
      return stem + `<div class="pairs">${a.pairs.map((p, i) => `<div>${i + 1}. ${mathTextHtml(p.left)}</div><div>${mathTextHtml(reveal ? `→ ${p.right}` : '…')}</div>`).join('')}</div>`;
    case 'short_answer':
      return stem + (reveal ? `<div class="ans">Đáp án: ${mathTextHtml(a.answer)}</div>` : hint('✎', 'Nhập câu trả lời ngắn trên điện thoại'));
    case 'fill_blank':
      return stem + (reveal ? `<div class="ans">Đáp án: ${a.answers.map((x, i) => `(${i + 1}) ${mathTextHtml(x)}`).join('; ')}</div>` : hint('✎', 'Điền vào chỗ trống trên điện thoại'));
    case 'essay':
      return stem + hint('✎', 'Trình bày bài làm trên điện thoại');
    case 'word_cloud':
      return stem + hint('☁', a.maxWords > 1 ? `Gửi tối đa ${a.maxWords} từ khóa trên điện thoại` : 'Gửi một từ khóa trên điện thoại');
    case 'open_text':
      return stem + hint('💬', 'Viết câu trả lời trên điện thoại');
  }
}

/**
 * Bản slide gửi cho điện thoại học sinh: bỏ ghi chú người trình bày và mọi đáp án.
 * Slide câu hỏi/hoạt động chỉ còn nội dung câu hỏi (học sinh trả lời trong thẻ câu hỏi riêng khi giáo viên mở).
 */
export function studentSafeSlide(slide: Slide): Slide {
  const base = { ...slide, notes: '', quiz: null, activity: null };
  if (slide.layout === 'quiz' || slide.layout === 'activity') {
    const stem = slide.layout === 'quiz' ? slide.quiz?.question ?? '' : slide.activity?.stem ?? '';
    const a = slide.activity;
    const opts =
      slide.layout === 'quiz'
        ? (slide.quiz?.options ?? []).map((o, i) => `${LETTERS[i]}. ${o}`)
        : a && (a.type === 'mcq' || a.type === 'poll')
          ? a.options.map((o, i) => `${LETTERS[i]}. ${o}`)
          : a?.type === 'true_false'
            ? a.statements.map((x, i) => `${'abcdef'[i]}) ${x.text}`)
            : [];
    const body = [stem, ...opts].map((l) => l.replace(/\n+/g, ' ')).join('\n');
    return slideSchema.parse({ ...base, layout: 'content', title: slide.title || 'Hoạt động', body, body2: '', imageId: null, imageCaption: '' });
  }
  if (slide.layout === 'picture') return slideSchema.parse({ ...base, body: '', body2: '' });
  return slideSchema.parse(base);
}

let n = 0;
export const newSlideId = () => `s${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function blankSlide(layout: SlideLayout = 'content'): Slide {
  return slideSchema.parse({ id: newSlideId(), layout, title: layout === 'activity' ? 'Hoạt động' : '', quiz: layout === 'quiz' ? { question: '', options: ['', '', '', ''], answerIndex: 0 } : null });
}

/** Câu hỏi (mọi dạng) hoặc khảo sát → slide hoạt động; đáp án và lời giải đưa vào ghi chú người trình bày. */
/** Ghi chú đáp án / lời giải của hoạt động (chỉ cho giáo viên: ghi chú người trình bày, PowerPoint). */
export function activityAnswerNotes(item: LiveItem): string[] {
  const notes: string[] = [];
  if (item.type === 'mcq') notes.push(`Đáp án: ${LETTERS[item.answerIndex] ?? '?'}`);
  else if (item.type === 'true_false') notes.push(`Đáp án: ${item.statements.map((x, i) => `${'abcdef'[i]}) ${x.correct ? 'Đúng' : 'Sai'}`).join('; ')}`);
  else if (item.type === 'short_answer') notes.push(`Đáp án: ${item.answer}`);
  else if (item.type === 'fill_blank') notes.push(`Đáp án: ${item.answers.join('; ')}`);
  else if (item.type === 'matching') notes.push(`Đáp án: ${item.pairs.map((p) => `${p.left} → ${p.right}`).join('; ')}`);
  else if (item.type === 'essay') notes.push(`Bài làm mẫu: ${item.sampleAnswer}`);
  if ('explanation' in item && item.explanation) notes.push(`Giải thích: ${item.explanation}`);
  return notes.filter((n) => !/^(Đáp án|Bài làm mẫu|Giải thích): *$/.test(n));
}

export function activitySlide(item: LiveItem, title = 'Hoạt động'): Slide {
  const notes = activityAnswerNotes(item);
  // Hoạt động có thể còn là bản nháp (đề trống) khi giáo viên vừa bấm thêm: không kiểm tra ở đây;
  // khi lưu, deckSchema và activityProblems sẽ chặn hoạt động chưa hợp lệ.
  return { ...slideSchema.parse({ id: newSlideId(), layout: 'activity', title, notes: notes.join('\n') }), activity: item };
}

/** Câu trắc nghiệm trong ngân hàng → slide câu hỏi (đáp án và lời giải đưa vào ghi chú người trình bày). */
export function quizSlideFromQuestion(q: Extract<Question, { type: 'mcq' }>, title = 'Câu hỏi'): Slide {
  return slideSchema.parse({
    id: newSlideId(),
    layout: 'quiz',
    title,
    quiz: { question: q.stem, options: q.options.slice(0, 6), answerIndex: Math.min(q.answerIndex, 5) },
    notes: `Đáp án: ${LETTERS[q.answerIndex] ?? '?'}${q.explanation ? `\nGiải thích: ${q.explanation}` : ''}`,
  });
}

const lines = (xs: string[]) => xs.map((x) => `- ${x.replace(/\n+/g, ' ')}`).join('\n');

/**
 * Giáo án → khung bài trình chiếu (chỉ dùng nội dung đã có trong giáo án, không tự thêm kiến thức):
 * tiêu đề, mục tiêu, từng hoạt động (nội dung + nhiệm vụ học sinh), phiếu học tập, câu hỏi tương tác.
 */
export function deckFromLesson(plan: LessonPlan, meta: { subject: string; grade: number }): Deck {
  const slides: Slide[] = [];
  const add = (s: Partial<Slide> & { layout: SlideLayout }) => slides.push(slideSchema.parse({ id: newSlideId(), ...s }));
  add({ layout: 'title', title: plan.title, subtitle: `${meta.subject} – Lớp ${meta.grade}` });
  add({ layout: 'content', title: 'Mục tiêu bài học', body: lines([...plan.objectives.knowledge, ...plan.objectives.competencies.slice(0, 2)]) });
  const acts: [string, LessonPlan['activities']['warmUp']][] = [
    ['Mở đầu', plan.activities.warmUp],
    ...plan.activities.knowledge.map((a, i): [string, LessonPlan['activities']['warmUp']] => [`Hình thành kiến thức ${i + 1}`, a]),
    ['Luyện tập', plan.activities.practice],
    ['Vận dụng', plan.activities.application],
  ];
  for (const [label, a] of acts) {
    add({ layout: 'section', title: a.name, subtitle: `Hoạt động: ${label}` });
    const tasks = a.organization.map((o) => o.students).filter(Boolean);
    add({
      layout: 'content',
      title: a.name,
      body: [a.content, ...(tasks.length ? [lines(tasks)] : [])].join('\n'),
      notes: [`Mục tiêu: ${a.objective}`, `Sản phẩm: ${a.product}`, ...a.organization.map((o) => `${o.step} – GV: ${o.teacher}`)].join('\n'),
    });
  }
  if (plan.worksheet.length)
    add({
      layout: 'content',
      title: 'Phiếu học tập',
      body: plan.worksheet.map((w, i) => `Câu ${i + 1}. ${w.question.replace(/\n+/g, ' ')}`).join('\n'),
      notes: plan.worksheet.map((w, i) => `Câu ${i + 1} – đáp án: ${w.answer}`).join('\n'),
    });
  for (const q of plan.interactiveQuestions)
    add({ layout: 'content', title: 'Câu hỏi thảo luận', body: q.question, notes: `Thời điểm: ${q.moment}\nKỳ vọng: ${q.expected}` });
  return deckSchema.parse({ title: plan.title, subject: meta.subject, grade: meta.grade, theme: 'light', slides });
}

/** Bài trình chiếu do AI soạn → Deck (slide hoạt động giữ đáp án trong ghi chú người trình bày). */
export function deckFromAi(ai: AiDeck, meta: { subject: string; grade: number | null }): Deck {
  const bl = (xs: string[]) => xs.map((x) => `- ${x.replace(/\n+/g, ' ')}`).join('\n');
  const slides: Slide[] = ai.slides.map((s) => {
    switch (s.kind) {
      case 'title':
      case 'section':
        return slideSchema.parse({ id: newSlideId(), layout: s.kind, title: s.title, subtitle: s.subtitle, notes: s.notes });
      case 'content':
        return slideSchema.parse({ id: newSlideId(), layout: 'content', title: s.title, body: bl(s.bullets), notes: s.notes });
      case 'two_column':
        return slideSchema.parse({ id: newSlideId(), layout: 'two_column', title: s.title, body: bl(s.left), body2: bl(s.right), notes: s.notes });
      case 'activity':
        return activitySlide(s.item, s.title);
    }
  });
  return deckSchema.parse({ title: ai.title, subject: meta.subject, grade: meta.grade, theme: 'light', slides });
}

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">`;

/** Trang trống chứa CSS slide, dùng cho cửa sổ đo bố cục khi xuất PowerPoint. */
export function slideStageHtml(katexCss: string): string {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">${CSP}<style>${katexCss}\n${SLIDE_CSS}\nhtml,body{margin:0;padding:0;background:#fff;overflow:hidden}::-webkit-scrollbar{display:none}</style></head><body><div id="root"></div></body></html>`;
}

/** Cả bài trình chiếu thành một tài liệu in PDF: mỗi slide một trang 13,333 × 7,5 in (16:9). */
export function deckPrintHtml(deck: Deck, katexCss: string, images: ReadonlyMap<string, string>): string {
  const pages = deck.slides
    .map((s, i) => `<div class="page">${slideHtml(s, deck.theme, { number: s.layout === 'picture' || s.layout === 'blank' ? undefined : i + 1, total: deck.slides.length, imageSrc: s.imageId ? (images.get(s.imageId) ?? null) : null, images })}</div>`)
    .join('');
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">${CSP}<title>${esc(deck.title)}</title><style>${katexCss}\n${SLIDE_CSS}
@page{size:13.333in 7.5in;margin:0}html,body{margin:0;padding:0}
.page{width:1280px;height:720px;overflow:hidden;break-after:page;page-break-after:always}
.page:last-child{break-after:auto;page-break-after:auto}
.page .edu-slide{zoom:0.66667}</style></head><body>${pages}</body></html>`;
}
