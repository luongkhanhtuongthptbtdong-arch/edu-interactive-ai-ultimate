import JSZip from 'jszip';
import type { Block, Cell, DocModel, Inline } from './model.js';
import { latexToOmml } from './omml.js';
import { esc } from './xml.js';

/**
 * Ghi DOCX (Office Open XML) trực tiếp: khổ A4, lề 2–2–3–2 cm, Times New Roman 13pt (theo thể thức văn bản thường dùng),
 * công thức là OMML (phương trình Word chỉnh sửa được).
 */

const NS = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
].join(' ');

const TWIP_PER_CM = 567;
const TEXT_WIDTH = Math.round(16 * TWIP_PER_CM); // A4 21cm − lề trái 3cm − lề phải 2cm

export interface DocxResult {
  data: Uint8Array;
  /** Cảnh báo (vd. công thức sai cú pháp được giữ dạng chữ). */
  warnings: string[];
}

class Writer {
  warnings: string[] = [];
  images: Uint8Array[] = [];
  /** Mỗi danh sách đánh số có một w:num riêng để bắt đầu lại từ 1. */
  orderedLists = 0;
  private drawingId = 1;

  runs(rs: Inline[]): string {
    return rs
      .map((r) => {
        if (r.t === 'br') return '<w:r><w:br/></w:r>';
        if (r.t === 'math') {
          const o = latexToOmml(r.latex);
          if (o.error) {
            this.warnings.push(`Công thức lỗi, giữ dạng chữ: ${r.latex} (${o.error})`);
            return this.text({ t: 'text', text: `$${r.latex}$`, color: 'C00000' });
          }
          return o.xml;
        }
        return this.text(r);
      })
      .join('');
  }

  private text(r: Extract<Inline, { t: 'text' }>): string {
    const pr = [
      r.bold ? '<w:b/><w:bCs/>' : '',
      r.italic ? '<w:i/><w:iCs/>' : '',
      r.underline ? '<w:u w:val="single"/>' : '',
      r.color ? `<w:color w:val="${esc(r.color)}"/>` : '',
      r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>` : '',
    ].join('');
    // Tab giữ nguyên bằng w:tab
    return r.text
      .split('\t')
      .map((s, i) => `${i ? `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:tab/></w:r>` : ''}${s ? `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(s)}</w:t></w:r>` : ''}`)
      .join('');
  }

  block(bl: Block): string {
    switch (bl.type) {
      case 'title':
        return `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${this.runs(bl.runs)}</w:p>`;
      case 'heading':
        return `<w:p><w:pPr><w:pStyle w:val="Heading${bl.level}"/>${bl.align ? `<w:jc w:val="${bl.align}"/>` : ''}</w:pPr>${this.runs(bl.runs)}</w:p>`;
      case 'paragraph': {
        const ind =
          bl.indentCm || bl.hangingCm
            ? `<w:ind w:left="${Math.round(((bl.indentCm ?? 0) + (bl.hangingCm ?? 0)) * TWIP_PER_CM)}"${bl.hangingCm ? ` w:hanging="${Math.round(bl.hangingCm * TWIP_PER_CM)}"` : ''}/>`
            : '';
        const pr = [
          bl.keepNext ? '<w:keepNext/>' : '',
          bl.spaceAfterPt !== undefined ? `<w:spacing w:after="${Math.round(bl.spaceAfterPt * 20)}"/>` : '',
          ind,
          bl.align ? `<w:jc w:val="${bl.align}"/>` : '',
        ].join('');
        return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${this.runs(bl.runs)}</w:p>`;
      }
      case 'math': {
        const o = latexToOmml(bl.latex, true);
        if (o.error) {
          this.warnings.push(`Công thức lỗi, giữ dạng chữ: ${bl.latex} (${o.error})`);
          return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${this.runs([{ t: 'text', text: `$$${bl.latex}$$`, color: 'C00000' }])}</w:p>`;
        }
        return `<w:p>${o.xml}</w:p>`;
      }
      case 'list': {
        const numId = bl.ordered ? 2 + this.orderedLists++ : 1;
        return bl.items.map((it) => `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${this.runs(it)}</w:p>`).join('');
      }
      case 'table':
        return this.table(bl);
      case 'image':
        return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>${this.image(bl)}</w:r></w:p>`;
      case 'pageBreak':
        return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    }
  }

  private table(bl: Extract<Block, { type: 'table' }>): string {
    const cols = Math.max(...bl.rows.map((r) => r.length));
    const pct = bl.widths && bl.widths.length === cols ? bl.widths : Array.from({ length: cols }, () => 100 / cols);
    const sum = pct.reduce((s, x) => s + x, 0);
    const tw = pct.map((x) => Math.round((x / sum) * TEXT_WIDTH));
    const border = bl.borders === false ? 'none' : 'single';
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="${border}" w:sz="4" w:space="0" w:color="auto"/>`).join('');
    const tc = (c: Cell, w: number) =>
      `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${c.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${esc(c.shade)}"/>` : ''}</w:tcPr>${
        c.blocks.length ? c.blocks.map((x) => this.block(x)).join('') : '<w:p/>'
      }</w:tc>`;
    const rows = bl.rows
      .map(
        (r, i) =>
          `<w:tr>${i < (bl.headerRows ?? 0) ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${Array.from({ length: cols }, (_, c) => tc(r[c] ?? { blocks: [] }, tw[c]!)).join('')}</w:tr>`,
      )
      .join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${TEXT_WIDTH}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${tw
      .map((w) => `<w:gridCol w:w="${w}"/>`)
      .join('')}</w:tblGrid>${rows}</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`;
  }

  private image(bl: Extract<Block, { type: 'image' }>): string {
    this.images.push(bl.png);
    const rid = `rIdImg${this.images.length}`;
    const id = this.drawingId++;
    const cx = Math.round(bl.widthCm * 360000);
    const cy = Math.round(bl.heightCm * 360000);
    const alt = esc(bl.alt ?? 'Hình');
    return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Hinh ${id}" descr="${alt}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="hinh${id}.png" descr="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
  }
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="200"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:bCs/><w:i/><w:iCs/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>
</w:styles>`;

function numbering(orderedLists: number): string {
  const lvl = (fmt: string, text: string) =>
    `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl>`;
  const nums = ['<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'];
  for (let i = 0; i < orderedLists; i++)
    nums.push(`<w:num w:numId="${2 + i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${lvl('bullet', '•')}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl('decimal', '%1.')}</w:abstractNum>${nums.join('')}</w:numbering>`;
}

export async function toDocx(doc: DocModel): Promise<DocxResult> {
  const w = new Writer();
  const body = doc.blocks.map((b) => w.block(b)).join('');
  const hasFooter = doc.pageNumbers !== false || !!doc.footer;
  const sect = `<w:sectPr>${hasFooter ? '<w:footerReference w:type="default" r:id="rIdFooter"/>' : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const zip = new JSZip();
  const imgRels = w.images.map((_, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.png"/>`).join('');
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${imgRels}</Relationships>`,
  );
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`);
  zip.file('word/styles.xml', STYLES);
  zip.file('word/numbering.xml', numbering(w.orderedLists));
  zip.file(
    'word/settings.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><m:mathPr><m:mathFont m:val="Cambria Math"/><m:brkBin m:val="before"/><m:brkBinSub m:val="--"/><m:smallFrac m:val="0"/><m:dispDef/><m:lMargin m:val="0"/><m:rMargin m:val="0"/><m:defJc m:val="centerGroup"/><m:wrapIndent m:val="1440"/><m:intLim m:val="subSup"/><m:naryLim m:val="undOvr"/></m:mathPr><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
  );
  const footerText = doc.footer ? `<w:r><w:t xml:space="preserve">${esc(doc.footer)}${doc.pageNumbers !== false ? ' — ' : ''}</w:t></w:r>` : '';
  const pageNo = doc.pageNumbers !== false ? '<w:r><w:t xml:space="preserve">Trang </w:t></w:r><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>' : '';
  zip.file(
    'word/footer1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>${footerText}${pageNo}</w:p></w:ftr>`,
  );
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(doc.title)}</dc:title>${doc.subject ? `<dc:subject>${esc(doc.subject)}</dc:subject>` : ''}<dc:creator>${esc(doc.author ?? 'EDU INTERACTIVE AI ULTIMATE')}</dc:creator><dc:language>vi-VN</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  );
  zip.file(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>EDU INTERACTIVE AI ULTIMATE</Application></Properties>`,
  );
  w.images.forEach((img, i) => zip.file(`word/media/image${i + 1}.png`, img));
  const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { data, warnings: w.warnings };
}
