import katex from 'katex';
import { elements, esc, parseXml, textOf, type XmlEl } from './xml.js';

/**
 * LaTeX → MathML (KaTeX) → OMML (Office Math Markup Language).
 * Kết quả là phương trình Word gốc, giáo viên chỉnh sửa được bằng trình soạn phương trình của Word — không phải ảnh.
 * Hỗ trợ: phân số, căn, mũ/chỉ số, tổng/tích/tích phân có cận, giới hạn, dấu ngoặc co giãn, dấu mũ (vectơ, góc…),
 * gạch trên/dưới, hệ phương trình (cases), ma trận, chữ thường trong công thức.
 */

const NARY = new Set(['∑', '∏', '∐', '∫', '∬', '∭', '∮', '∯', '∰', '⋃', '⋂', '⋁', '⋀', '⨁', '⨂']);
const ACCENTS: Record<string, string> = {
  '⃗': '⃗', '→': '⃗', '^': '̂', 'ˆ': '̂', '̂': '̂', '~': '̃', '˜': '̃', '̃': '̃',
  'ˉ': '̅', '¯': '̅', '˙': '̇', '¨': '̈', '´': '́', '`': '̀', 'ˇ': '̌', '˘': '̆', '←': '⃖',
};
/** Dấu phụ dạng ký tự rời (KaTeX phân rã chữ có dấu như "ó") → dấu kết hợp Unicode để ghép lại thành một chữ. */
const COMBINING: Record<string, string> = {
  'ˊ': '\u0301', '´': '\u0301', 'ˋ': '\u0300', '`': '\u0300', '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303',
  'ˉ': '\u0304', '¯': '\u0304', '˘': '\u0306', '˙': '\u0307', '¨': '\u0308', '˚': '\u030a', 'ˇ': '\u030c', '\u0309': '\u0309',
};
/** Ký hiệu quan hệ: thân của ∑/∫ dừng tại đây (vd ∑ i = …). */
const RELATIONS = new Set(['=', '<', '>', '≤', '≥', '≠', '≈', '≡', '⇒', '⇔', '→', '←', '↔', '∼', '≃', '≅', ',', ';', '⩽', '⩾']);
const FENCE_MAP: Record<string, string> = { '∣': '|', '∥': '‖', '⟨': '⟨', '⟩': '⟩' };
const OVERLINE = new Set(['‾', '¯', '̅', '―', '—', '_']);
const BRACES: Record<string, 'top' | 'bot'> = { '⏞': 'top', '⏟': 'bot', '︷': 'top', '︸': 'bot' };

const R_FONT = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';

function run(text: string, style: 'p' | 'b' | 'bi' | 'i' | null = null, normalText = false): string {
  if (!text) return '';
  const props = [normalText ? '<m:nor/>' : '', style ? `<m:sty m:val="${style}"/>` : ''].join('');
  return `<m:r>${props ? `<m:rPr>${props}</m:rPr>` : ''}${R_FONT}<m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
}

const isMo = (e: XmlEl | undefined, ch?: string) => !!e && e.name === 'mo' && (ch === undefined || textOf(e).trim() === ch);
const naryChar = (e: XmlEl | undefined): string | null => {
  if (!e) return null;
  if (e.name === 'mo') {
    const t = textOf(e).trim();
    return NARY.has(t) ? t : null;
  }
  if (e.name === 'mrow' || e.name === 'mstyle') {
    const kids = elements(e);
    return kids.length === 1 ? naryChar(kids[0]) : null;
  }
  return null;
};
/** Phần tử mang dấu tổng/tích phân (có hoặc không có cận). */
function naryOf(e: XmlEl): { chr: string; sub: XmlEl | null; sup: XmlEl | null; under: boolean } | null {
  const k = elements(e);
  const direct = naryChar(e);
  if (direct && e.name === 'mo') return { chr: direct, sub: null, sup: null, under: false };
  const chr = naryChar(k[0]);
  if (!chr) return null;
  switch (e.name) {
    case 'msub':
      return { chr, sub: k[1] ?? null, sup: null, under: false };
    case 'msup':
      return { chr, sub: null, sup: k[1] ?? null, under: false };
    case 'msubsup':
      return { chr, sub: k[1] ?? null, sup: k[2] ?? null, under: false };
    case 'munder':
      return { chr, sub: k[1] ?? null, sup: null, under: true };
    case 'mover':
      return { chr, sub: null, sup: k[1] ?? null, under: true };
    case 'munderover':
      return { chr, sub: k[1] ?? null, sup: k[2] ?? null, under: true };
    default:
      return null;
  }
}

function nary(n: NonNullable<ReturnType<typeof naryOf>>, body: string): string {
  const isInt = /[∫∬∭∮∯∰]/.test(n.chr);
  const loc = n.under || !isInt ? 'undOvr' : 'subSup';
  const pr = [
    `<m:chr m:val="${esc(n.chr)}"/>`,
    `<m:limLoc m:val="${n.under ? 'undOvr' : isInt ? 'subSup' : loc}"/>`,
    n.sub ? '' : '<m:subHide m:val="1"/>',
    n.sup ? '' : '<m:supHide m:val="1"/>',
  ].join('');
  return `<m:nary><m:naryPr>${pr}</m:naryPr><m:sub>${n.sub ? conv(n.sub) : ''}</m:sub><m:sup>${n.sup ? conv(n.sup) : ''}</m:sup><m:e>${body}</m:e></m:nary>`;
}

/** Một dãy phần tử: gom dấu ngoặc \left…\right thành m:d, dấu tổng/tích phân lấy phần còn lại làm thân. */
function row(kids: XmlEl[]): string {
  const k = kids.filter((e) => e.name !== 'annotation' && e.name !== 'annotation-xml');
  if (k.length >= 2 && isMo(k[0]) && k[0]!.attrs.fence === 'true' && isMo(k[k.length - 1]) && k[k.length - 1]!.attrs.fence === 'true') {
    const fence = (x: XmlEl) => {
      const c = textOf(x).trim();
      return FENCE_MAP[c] ?? c;
    };
    const beg = fence(k[0]!);
    const end = fence(k[k.length - 1]!);
    return `<m:d><m:dPr><m:begChr m:val="${esc(beg)}"/><m:endChr m:val="${esc(end)}"/></m:dPr><m:e>${row(k.slice(1, -1))}</m:e></m:d>`;
  }
  let out = '';
  for (let i = 0; i < k.length; i++) {
    const n = naryOf(k[i]!);
    if (n) {
      let j = i + 1;
      while (j < k.length && !(isMo(k[j]) && RELATIONS.has(textOf(k[j]!).trim()))) j++;
      out += nary(n, row(k.slice(i + 1, j)));
      i = j - 1;
      continue;
    }
    out += conv(k[i]!);
  }
  return out;
}

function conv(e: XmlEl): string {
  const k = elements(e);
  const t = () => textOf(e).replace(/\s+/g, ' ');
  switch (e.name) {
    case 'annotation':
    case 'annotation-xml':
    case 'mphantom':
    case 'mprescripts':
    case 'none':
      return '';
    case 'mi': {
      const v = e.attrs.mathvariant;
      const s = t().trim();
      if (v === 'bold') return run(s, 'b');
      if (v === 'bold-italic') return run(s, 'bi');
      if (v === 'normal' || [...s].length > 1) return run(s, 'p');
      return run(s);
    }
    case 'mn':
      return run(t().trim(), e.attrs.mathvariant === 'bold' ? 'b' : null);
    case 'mo':
      return run(t().trim(), 'p');
    case 'mtext':
    case 'ms':
      return run(t(), null, true);
    case 'mspace': {
      const w = parseFloat(e.attrs.width ?? '0');
      return w >= 0.25 ? run(w >= 1 ? ' ' : ' ', 'p') : '';
    }
    case 'mfrac': {
      const noBar = e.attrs.linethickness !== undefined && parseFloat(e.attrs.linethickness) === 0;
      return `<m:f>${noBar ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}<m:num>${conv(k[0]!)}</m:num><m:den>${conv(k[1]!)}</m:den></m:f>`;
    }
    case 'msqrt':
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${row(k)}</m:e></m:rad>`;
    case 'mroot':
      return `<m:rad><m:deg>${conv(k[1]!)}</m:deg><m:e>${conv(k[0]!)}</m:e></m:rad>`;
    case 'msup':
      return `<m:sSup><m:e>${conv(k[0]!)}</m:e><m:sup>${conv(k[1]!)}</m:sup></m:sSup>`;
    case 'msub':
      return `<m:sSub><m:e>${conv(k[0]!)}</m:e><m:sub>${conv(k[1]!)}</m:sub></m:sSub>`;
    case 'msubsup':
      return `<m:sSubSup><m:e>${conv(k[0]!)}</m:e><m:sub>${conv(k[1]!)}</m:sub><m:sup>${conv(k[2]!)}</m:sup></m:sSubSup>`;
    case 'mover': {
      const mark = textOf(k[1]!).trim();
      // Chữ có dấu bị phân rã (vd \text{có}): ghép lại thành một ký tự
      const base = k[0]!;
      const baseText = textOf(base);
      if (base.name === 'mtext' && [...baseText].length === 1 && COMBINING[mark]) return run((baseText + COMBINING[mark]).normalize('NFC'), null, true);
      if (BRACES[mark]) return `<m:groupChr><m:groupChrPr><m:chr m:val="${esc(mark)}"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr><m:e>${conv(k[0]!)}</m:e></m:groupChr>`;
      if (isMo(k[1]) && OVERLINE.has(mark)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${conv(k[0]!)}</m:e></m:bar>`;
      if (isMo(k[1]) && (e.attrs.accent === 'true' || ACCENTS[mark])) {
        const chr = ACCENTS[mark] ?? mark;
        return `<m:acc><m:accPr><m:chr m:val="${esc(chr)}"/></m:accPr><m:e>${conv(k[0]!)}</m:e></m:acc>`;
      }
      return `<m:limUpp><m:e>${conv(k[0]!)}</m:e><m:lim>${conv(k[1]!)}</m:lim></m:limUpp>`;
    }
    case 'munder': {
      const mark = textOf(k[1]!).trim();
      if (BRACES[mark]) return `<m:groupChr><m:groupChrPr><m:chr m:val="${esc(mark)}"/></m:groupChrPr><m:e>${conv(k[0]!)}</m:e></m:groupChr>`;
      if (isMo(k[1]) && (OVERLINE.has(mark) || mark === '̲')) return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${conv(k[0]!)}</m:e></m:bar>`;
      return `<m:limLow><m:e>${conv(k[0]!)}</m:e><m:lim>${conv(k[1]!)}</m:lim></m:limLow>`;
    }
    case 'munderover':
      return `<m:limUpp><m:e><m:limLow><m:e>${conv(k[0]!)}</m:e><m:lim>${conv(k[1]!)}</m:lim></m:limLow></m:e><m:lim>${conv(k[2]!)}</m:lim></m:limUpp>`;
    case 'mtable': {
      const rows = k.filter((r) => r.name === 'mtr' || r.name === 'mlabeledtr').map((r) => elements(r).filter((c) => c.name === 'mtd').slice(r.name === 'mlabeledtr' ? 1 : 0));
      const cols = Math.max(1, ...rows.map((r) => r.length));
      if (cols === 1) return `<m:eqArr>${rows.map((r) => `<m:e>${r[0] ? row(elements(r[0])) : ''}</m:e>`).join('')}</m:eqArr>`;
      const jc = e.attrs.columnalign?.startsWith('left') ? 'left' : 'center';
      return `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${cols}"/><m:mcJc m:val="${jc}"/></m:mcPr></m:mc></m:mcs></m:mPr>${rows
        .map((r) => `<m:mr>${Array.from({ length: cols }, (_, c) => `<m:e>${r[c] ? row(elements(r[c]!)) : ''}</m:e>`).join('')}</m:mr>`)
        .join('')}</m:m>`;
    }
    default:
      // math, semantics, mrow, mstyle, mpadded, menclose, merror, mfenced…
      return row(k);
  }
}

export interface OmmlResult {
  xml: string;
  error?: string;
}

/** Chuyển LaTeX thành OMML. Lỗi cú pháp ⇒ trả về đoạn chữ thường kèm `error` (không làm hỏng tài liệu). */
export function latexToOmml(latex: string, display = false): OmmlResult {
  try {
    const html = katex.renderToString(latex, { output: 'mathml', displayMode: display, throwOnError: true, strict: 'ignore', trust: false });
    const m = /<math[\s\S]*<\/math>/.exec(html);
    if (!m) throw new Error('KaTeX không sinh MathML');
    const math = elements(parseXml(m[0]))[0]!;
    let inner = row(elements(math));
    // Gộp các đoạn chữ thường liền kề (KaTeX tách "có" thành nhiều phần tử)
    const NOR = `<m:r><m:rPr><m:nor/></m:rPr>${R_FONT}<m:t xml:space="preserve">`;
    const merge = new RegExp(`${NOR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^<]*)</m:t></m:r>${NOR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    let prev = '';
    while (prev !== inner) {
      prev = inner;
      inner = inner.replace(merge, `${NOR}$1`);
    }
    const oMath = `<m:oMath>${inner}</m:oMath>`;
    return { xml: display ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${oMath}</m:oMathPara>` : oMath };
  } catch (e) {
    return { xml: '', error: (e as Error).message.replace(/^KaTeX parse error: /, '') };
  }
}
