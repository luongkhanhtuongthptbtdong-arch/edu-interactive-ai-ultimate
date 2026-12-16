import katex from 'katex';
import type { Block, DocModel, Inline } from './model.js';
import { esc } from './xml.js';

/**
 * Dựng HTML tự chứa từ mô hình tài liệu. Công thức hiển thị bằng KaTeX (HTML + MathML ẩn cho trình đọc màn hình).
 * Dùng cho: in PDF (Chromium/Electron printToPDF, khổ A4 cùng lề với DOCX) và xuất HTML5 mở bằng trình duyệt.
 */

export interface HtmlOptions {
  /** CSS của KaTeX (nên nhúng sẵn phông chữ dạng data URI để tệp HTML tự chứa). Bỏ trống → công thức thiếu phông đẹp. */
  katexCss?: string;
  /** Thêm CSS riêng. */
  extraCss?: string;
  /** `print`: bố cục trang A4 cho PDF; `screen`: trang đọc trên màn hình (HTML5). Mặc định `print`. */
  mode?: 'print' | 'screen';
}

export interface HtmlResult {
  html: string;
  warnings: string[];
}

const BASE_CSS = `
*{box-sizing:border-box}
body{font-family:"Times New Roman",Times,serif;font-size:13pt;line-height:1.35;color:#000;margin:0}
.doc-title{text-align:center;font-weight:bold;font-size:16pt;margin:6pt 0 10pt}
h1{font-size:14pt;margin:12pt 0 6pt}
h2{font-size:13pt;margin:9pt 0 4pt}
h3{font-size:13pt;font-style:italic;margin:6pt 0 3pt}
h1,h2,h3{break-after:avoid;page-break-after:avoid}
p{margin:0 0 4pt}
.math-block{text-align:center;margin:4pt 0;overflow-x:auto}
ul,ol{margin:0 0 4pt;padding-left:1cm}
li{margin:0 0 2pt}
table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0 0 6pt}
td{vertical-align:top;padding:2pt 4pt}
table.bordered td{border:0.75pt solid #000}
tr{break-inside:avoid;page-break-inside:avoid}
td p:last-child{margin-bottom:0}
.img{text-align:center;margin:4pt 0}
.img img{max-width:100%}
.math-error{color:#c00000;font-family:monospace}
.page-break{break-after:page;page-break-after:always}
.keep-next{break-after:avoid;page-break-after:avoid}
.katex{font-size:1.05em}
`;

const PRINT_CSS = `@page{size:A4;margin:2cm 2cm 2cm 3cm}`;
const SCREEN_CSS = `body{background:#eef1f6}.page{background:#fff;max-width:21cm;margin:1cm auto;padding:2cm 2cm 2cm 3cm;box-shadow:0 1px 6px rgba(0,0,0,.15)}.page-break{border-top:1px dashed #bbb;margin:12pt 0}@media print{body{background:#fff}.page{box-shadow:none;margin:0;padding:0;max-width:none}.page-break{border:0;margin:0}}`;

function base64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

class HtmlWriter {
  warnings: string[] = [];

  math(latex: string, display: boolean): string {
    try {
      return katex.renderToString(latex, { displayMode: display, throwOnError: true, output: 'htmlAndMathml', strict: 'ignore', trust: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.warnings.push(`Công thức lỗi, giữ dạng chữ: ${latex} (${msg})`);
      return `<span class="math-error">${esc(display ? `$$${latex}$$` : `$${latex}$`)}</span>`;
    }
  }

  runs(rs: Inline[]): string {
    return rs
      .map((r) => {
        if (r.t === 'br') return '<br>';
        if (r.t === 'math') return this.math(r.latex, false);
        let s = esc(r.text).replace(/\t/g, '&emsp;');
        const style = [r.color ? `color:#${r.color.replace(/[^0-9a-fA-F]/g, '')}` : '', r.size ? `font-size:${r.size}pt` : ''].filter(Boolean).join(';');
        if (style) s = `<span style="${style}">${s}</span>`;
        if (r.underline) s = `<u>${s}</u>`;
        if (r.italic) s = `<i>${s}</i>`;
        if (r.bold) s = `<b>${s}</b>`;
        return s;
      })
      .join('');
  }

  block(bl: Block): string {
    switch (bl.type) {
      case 'title':
        return `<div class="doc-title">${this.runs(bl.runs)}</div>`;
      case 'heading':
        return `<h${bl.level}${bl.align ? ` style="text-align:${bl.align === 'both' ? 'justify' : bl.align}"` : ''}>${this.runs(bl.runs)}</h${bl.level}>`;
      case 'paragraph': {
        const st = [
          bl.align ? `text-align:${bl.align === 'both' ? 'justify' : bl.align}` : '',
          bl.indentCm || bl.hangingCm ? `padding-left:${(bl.indentCm ?? 0) + (bl.hangingCm ?? 0)}cm` : '',
          bl.hangingCm ? `text-indent:-${bl.hangingCm}cm` : '',
          bl.spaceAfterPt !== undefined ? `margin-bottom:${bl.spaceAfterPt}pt` : '',
        ].filter(Boolean);
        return `<p${bl.keepNext ? ' class="keep-next"' : ''}${st.length ? ` style="${st.join(';')}"` : ''}>${this.runs(bl.runs) || '&nbsp;'}</p>`;
      }
      case 'math':
        return `<div class="math-block">${this.math(bl.latex, true)}</div>`;
      case 'list': {
        const tag = bl.ordered ? 'ol' : 'ul';
        return `<${tag}>${bl.items.map((it) => `<li>${this.runs(it)}</li>`).join('')}</${tag}>`;
      }
      case 'table': {
        const cols = Math.max(...bl.rows.map((r) => r.length));
        const pct = bl.widths && bl.widths.length === cols ? bl.widths : Array.from({ length: cols }, () => 100 / cols);
        const sum = pct.reduce((s, x) => s + x, 0);
        const colgroup = `<colgroup>${pct.map((x) => `<col style="width:${((x / sum) * 100).toFixed(2)}%">`).join('')}</colgroup>`;
        const head = bl.headerRows ?? 0;
        const row = (r: (typeof bl.rows)[number]) =>
          `<tr>${Array.from({ length: cols }, (_, c) => {
            const cell = r[c];
            const shade = cell?.shade ? ` style="background:#${cell.shade.replace(/[^0-9a-fA-F]/g, '')}"` : '';
            return `<td${shade}>${cell ? cell.blocks.map((x) => this.block(x)).join('') : ''}</td>`;
          }).join('')}</tr>`;
        const thead = head ? `<thead>${bl.rows.slice(0, head).map(row).join('')}</thead>` : '';
        return `<table${bl.borders === false ? '' : ' class="bordered"'}>${colgroup}${thead}<tbody>${bl.rows.slice(head).map(row).join('')}</tbody></table>`;
      }
      case 'image':
        return `<div class="img"><img src="data:image/png;base64,${base64(bl.png)}" alt="${esc(bl.alt ?? 'Hình')}" style="width:${bl.widthCm}cm;height:${bl.heightCm}cm"></div>`;
      case 'pageBreak':
        return '<div class="page-break"></div>';
    }
  }
}

export function toHtml(doc: DocModel, opts: HtmlOptions = {}): HtmlResult {
  const w = new HtmlWriter();
  const mode = opts.mode ?? 'print';
  const body = doc.blocks.map((b) => w.block(b)).join('\n');
  const css = [opts.katexCss ?? '', BASE_CSS, mode === 'print' ? PRINT_CSS : SCREEN_CSS, opts.extraCss ?? ''].join('\n');
  const meta = [
    doc.author ? `<meta name="author" content="${esc(doc.author)}">` : '',
    doc.subject ? `<meta name="description" content="${esc(doc.subject)}">` : '',
  ].join('');
  const html = `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="EDU INTERACTIVE AI ULTIMATE">${meta}<title>${esc(doc.title)}</title><style>${css}</style></head>
<body>${mode === 'screen' ? `<main class="page">${body}</main>` : body}</body></html>`;
  return { html, warnings: w.warnings };
}

/** Mẫu chân trang cho Chromium printToPDF (displayHeaderFooter), cùng nội dung với chân trang DOCX. */
export function pdfFooterTemplate(doc: Pick<DocModel, 'footer' | 'pageNumbers'>): string {
  const parts: string[] = [];
  if (doc.footer) parts.push(esc(doc.footer));
  if (doc.pageNumbers !== false) parts.push('Trang <span class="pageNumber"></span>/<span class="totalPages"></span>');
  return `<div style="width:100%;text-align:center;font-family:'Times New Roman',serif;font-size:10pt;color:#000">${parts.join(' — ')}</div>`;
}
