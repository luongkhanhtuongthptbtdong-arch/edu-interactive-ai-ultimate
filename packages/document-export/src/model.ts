/** Mô hình tài liệu dùng chung cho DOCX, HTML/PDF. Công thức luôn lưu dạng LaTeX, mỗi định dạng tự chuyển. */

export type Inline =
  | { t: 'text'; text: string; bold?: boolean; italic?: boolean; underline?: boolean; color?: string; size?: number }
  | { t: 'math'; latex: string }
  | { t: 'br' };

export interface Cell {
  blocks: Block[];
  /** Màu nền (hex, không có #). */
  shade?: string;
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; runs: Inline[]; align?: Align }
  | { type: 'title'; runs: Inline[] }
  | { type: 'paragraph'; runs: Inline[]; align?: Align; indentCm?: number; hangingCm?: number; keepNext?: boolean; spaceAfterPt?: number }
  | { type: 'math'; latex: string }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'table'; rows: Cell[][]; widths?: number[]; borders?: boolean; headerRows?: number }
  | { type: 'image'; png: Uint8Array; widthCm: number; heightCm: number; alt?: string }
  | { type: 'pageBreak' };

export type Align = 'left' | 'center' | 'right' | 'both';

export interface DocModel {
  title: string;
  author?: string;
  subject?: string;
  blocks: Block[];
  /** Chữ ở chân trang (trước số trang). */
  footer?: string;
  pageNumbers?: boolean;
}

/** Văn bản có công thức `$...$` (trong dòng) → các đoạn chữ/công thức; xuống dòng giữ nguyên. */
export function rich(text: string, style: Omit<Extract<Inline, { t: 'text' }>, 't' | 'text'> = {}): Inline[] {
  const out: Inline[] = [];
  const pushText = (s: string) => {
    const lines = s.split('\n');
    lines.forEach((ln, i) => {
      if (i > 0) out.push({ t: 'br' });
      if (ln) out.push({ t: 'text', text: ln, ...style });
    });
  };
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) pushText(text.slice(last, m.index));
    out.push({ t: 'math', latex: (m[1] ?? m[2])!.trim() });
    last = m.index + m[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return out;
}

/** Đoạn văn từ chuỗi có công thức; công thức khối `$$...$$` đứng riêng được tách thành khối công thức. */
export function paragraphs(text: string, opts: Partial<Extract<Block, { type: 'paragraph' }>> = {}): Block[] {
  const blocks: Block[] = [];
  for (const part of text.split(/\n{2,}/)) {
    const disp = /^\s*\$\$([\s\S]+?)\$\$\s*$/.exec(part);
    if (disp) blocks.push({ type: 'math', latex: disp[1]!.trim() });
    else if (part.trim()) blocks.push({ type: 'paragraph', runs: rich(part.trim()), ...opts });
  }
  return blocks;
}

export const p = (text: string, opts: Partial<Extract<Block, { type: 'paragraph' }>> = {}): Block => ({ type: 'paragraph', runs: rich(text), ...opts });
export const h = (level: 1 | 2 | 3, text: string, align?: Align): Block => ({ type: 'heading', level, runs: rich(text), align });
export const b = (text: string): Inline => ({ t: 'text', text, bold: true });
export const t = (text: string, style: Omit<Extract<Inline, { t: 'text' }>, 't' | 'text'> = {}): Inline => ({ t: 'text', text, ...style });
export const cell = (blocks: Block[] | string, shade?: string): Cell => ({ blocks: typeof blocks === 'string' ? [p(blocks)] : blocks, shade });
