import { readFile, stat } from 'node:fs/promises';
import { extname, basename } from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

export const MAX_SOURCE_CHARS = 60_000;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export interface ExtractedDoc {
  fileName: string;
  kind: 'pdf' | 'docx' | 'pptx' | 'txt';
  text: string;
  chars: number;
  truncated: boolean;
  pages?: number;
  warning?: string;
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');

/** PPTX: đọc chữ trong từng slide (a:t) và ghi chú, theo thứ tự slide. */
async function pptxText(buf: Buffer): Promise<{ text: string; pages: number }> {
  const zip = await JSZip.loadAsync(buf);
  const slideNo = (p: string) => Number(p.match(/(\d+)\.xml$/)?.[1] ?? 0);
  const slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => slideNo(a) - slideNo(b));
  const parts: string[] = [];
  for (const p of slides) {
    const xml = await zip.file(p)!.async('string');
    const paras = xml.split(/<\/a:p>/).map((para) => [...para.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXml(m[1]!)).join('')).filter((x) => x.trim());
    const notesPath = `ppt/notesSlides/notesSlide${slideNo(p)}.xml`;
    let notes = '';
    if (zip.file(notesPath)) {
      const nx = await zip.file(notesPath)!.async('string');
      notes = [...nx.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXml(m[1]!)).join(' ').trim();
    }
    parts.push(`--- Slide ${slideNo(p)} ---\n${paras.join('\n')}${notes ? `\n[Ghi chú] ${notes}` : ''}`);
  }
  return { text: parts.join('\n\n'), pages: slides.length };
}

/** Trích văn bản từ tài liệu ngay trên máy giáo viên. Ảnh/scan cần OCR (Giai đoạn 3). */
export async function extractDocument(path: string): Promise<ExtractedDoc> {
  const st = await stat(path);
  if (st.size > MAX_FILE_BYTES) throw new Error('File quá lớn (tối đa 50 MB).');
  const ext = extname(path).toLowerCase();
  const buf = await readFile(path);
  let text: string;
  let pages: number | undefined;
  let kind: ExtractedDoc['kind'];
  let warning: string | undefined;
  if (ext === '.pdf') {
    kind = 'pdf';
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const r = await extractText(pdf, { mergePages: false });
    pages = r.totalPages;
    text = (r.text as string[]).map((t, i) => `--- Trang ${i + 1} ---\n${t}`).join('\n\n');
    if (text.replace(/--- Trang \d+ ---/g, '').trim().length < 20 * (pages || 1))
      warning = 'PDF gần như không có lớp chữ (có thể là bản scan). Hãy chụp/xuất trang thành ảnh và dùng chức năng Quét ảnh để nhận dạng chữ.';
  } else if (ext === '.docx') {
    kind = 'docx';
    const r = await mammoth.extractRawText({ buffer: buf });
    text = r.value;
  } else if (ext === '.pptx') {
    kind = 'pptx';
    ({ text, pages } = await pptxText(buf));
  } else if (ext === '.txt' || ext === '.md') {
    kind = 'txt';
    text = buf.toString('utf8');
  } else {
    throw new Error('Định dạng chưa hỗ trợ. Hỗ trợ: PDF, DOCX, PPTX, TXT. Với ảnh, dùng chức năng Quét ảnh.');
  }
  text = text.normalize('NFC').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const truncated = text.length > MAX_SOURCE_CHARS;
  return { fileName: basename(path), kind, text: truncated ? text.slice(0, MAX_SOURCE_CHARS) : text, chars: text.length, truncated, pages, warning };
}
