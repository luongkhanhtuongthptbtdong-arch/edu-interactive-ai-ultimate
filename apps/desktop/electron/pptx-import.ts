import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';

/**
 * Nhập bài giảng PowerPoint (.pptx/.ppt) trực tiếp.
 *
 * Giữ nguyên hình thức bài gốc bằng cách nhờ phần mềm trình chiếu có sẵn trên máy chuyển sang PDF
 * (rồi ứng dụng vẽ từng trang thành slide ảnh như khi nhập PDF):
 *   1. Microsoft PowerPoint (Windows, điều khiển qua COM bằng PowerShell) — giống bản gốc nhất;
 *   2. LibreOffice (miễn phí);
 *   3. không có cả hai: tự đọc tệp .pptx, lấy chữ, ảnh và ghi chú — bố cục gốc KHÔNG giữ được (báo rõ cho giáo viên).
 * Trong mọi trường hợp, chữ của từng slide (để AI tạo câu hỏi) và ghi chú người trình bày lấy từ chính tệp .pptx.
 */

export const PPTX_MAX_BYTES = 200 * 1024 * 1024;
export const PPTX_MAX_SLIDES = 200;
const XML_MAX_BYTES = 20 * 1024 * 1024;
const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
const CONVERT_TIMEOUT_MS = 240_000;

export type Converter = 'powerpoint' | 'libreoffice';
export const ALL_CONVERTERS: Converter[] = ['powerpoint', 'libreoffice'];

export interface PptxPicture { data: Buffer; mime: 'image/png' | 'image/jpeg'; area: number }
export interface PptxSlide {
  /** Số thứ tự slide trong tệp (bắt đầu từ 1, tính cả slide ẩn). */
  number: number;
  hidden: boolean;
  title: string;
  subtitle: string;
  /** Chữ trên slide (không gồm tiêu đề), mỗi đoạn một dòng; đoạn trong khung nội dung có "- " ở đầu. */
  body: string;
  notes: string;
  /** Slide tiêu đề (ctrTitle/subTitle, không có nội dung khác). */
  isTitleSlide: boolean;
  pictures: PptxPicture[];
}
export interface PptxInfo { slides: PptxSlide[]; totalSlides: number; truncated: boolean }

export class PptxError extends Error {}

const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
    if (e[0] !== '#') return ENT[e]!;
    const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  });
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** Các đoạn (a:p) trong một khối chữ: chữ (a:t), xuống dòng (a:br), cấp thụt lề. */
function paragraphs(xml: string): { text: string; level: number }[] {
  const out: { text: string; level: number }[] = [];
  for (const m of xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const inner = m[1] ?? m[2] ?? '';
    const ppr = /<a:pPr\b[^>]*>/.exec(inner)?.[0] ?? '';
    const level = Number(attr(ppr, 'lvl') ?? 0) || 0;
    let text = '';
    for (const r of inner.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\s[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)) {
      text += r[0].startsWith('<a:br') ? '\n' : xmlText(r[1] ?? r[2] ?? '');
    }
    text = text.replace(/[ \t\u00a0]+/g, ' ').trim();
    if (text) out.push({ text, level });
  }
  return out;
}

async function readEntry(zip: JSZip, path: string, max = XML_MAX_BYTES): Promise<string | null> {
  const f = zip.file(path);
  if (!f) return null;
  const size = (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  if (typeof size === 'number' && size > max) throw new PptxError(`Phần "${path}" trong tệp quá lớn.`);
  const s = await f.async('string');
  if (s.length > max) throw new PptxError(`Phần "${path}" trong tệp quá lớn.`);
  return s;
}

/** Quan hệ (rels) của một phần: rId → đường dẫn đầy đủ trong gói, kèm loại quan hệ. */
async function rels(zip: JSZip, part: string): Promise<Map<string, { target: string; type: string }>> {
  const dir = posix.dirname(part);
  const xml = await readEntry(zip, posix.join(dir, '_rels', `${posix.basename(part)}.rels`));
  const map = new Map<string, { target: string; type: string }>();
  if (!xml) return map;
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id');
    const target = attr(m[0], 'Target');
    if (!id || !target || attr(m[0], 'TargetMode') === 'External') continue;
    const full = target.startsWith('/') ? target.slice(1) : posix.normalize(posix.join(dir, target));
    map.set(id, { target: full, type: attr(m[0], 'Type') ?? '' });
  }
  return map;
}

const num = (s: string | undefined) => (s && /^-?\d+$/.test(s) ? Number(s) : 0);

function mediaMime(buf: Buffer): PptxPicture['mime'] | null {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

/** Đọc nội dung bài PowerPoint (.pptx): thứ tự slide, slide ẩn, tiêu đề, chữ, ghi chú, ảnh. */
export async function readPptx(data: Buffer): Promise<PptxInfo> {
  if (data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])))
    throw new PptxError('Tệp có mật khẩu hoặc là định dạng PowerPoint cũ (.ppt): không đọc trực tiếp được nội dung.');
  if (data.subarray(0, 2).toString('latin1') !== 'PK') throw new PptxError('Tệp không phải bài PowerPoint (.pptx) hợp lệ.');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new PptxError('Tệp PowerPoint bị hỏng, không mở được.');
  }
  const pres = await readEntry(zip, 'ppt/presentation.xml');
  if (!pres) throw new PptxError('Tệp không phải bài PowerPoint (.pptx) hợp lệ.');
  const presRels = await rels(zip, 'ppt/presentation.xml');
  const ids = [...pres.matchAll(/<p:sldId\b[^>]*>/g)].map((m) => attr(m[0], 'r:id')).filter((x): x is string => !!x);
  const parts = ids.map((id) => presRels.get(id)?.target).filter((x): x is string => !!x && !!zip.file(x));
  const slides: PptxSlide[] = [];
  for (const [i, part] of parts.slice(0, PPTX_MAX_SLIDES).entries()) {
    const xml = (await readEntry(zip, part))!;
    const r = await rels(zip, part);
    const hidden = /<p:sld\b[^>]*\sshow="(0|false)"/.test(xml);
    let title = '';
    let subtitle = '';
    let hasCenterTitle = false;
    const blocks: { y: number; x: number; lines: string[] }[] = [];
    // Khung chữ (p:sp) — không lồng nhau; nằm trong nhóm (p:grpSp) vẫn bắt được.
    for (const m of xml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)) {
      const sp = m[1]!;
      const ph = /<p:ph\b[^>]*>/.exec(sp)?.[0];
      const phType = ph ? (attr(ph, 'type') ?? 'body') : null;
      if (phType && ['sldNum', 'dt', 'ftr', 'hdr'].includes(phType)) continue;
      const txBody = /<p:txBody>([\s\S]*?)<\/p:txBody>/.exec(sp)?.[1];
      if (!txBody) continue;
      const ps = paragraphs(txBody);
      if (!ps.length) continue;
      if ((phType === 'title' || phType === 'ctrTitle') && !title) {
        title = ps.map((p) => p.text.replace(/\n/g, ' ')).join(' ');
        hasCenterTitle ||= phType === 'ctrTitle';
        continue;
      }
      if (phType === 'subTitle' && !subtitle) {
        subtitle = ps.map((p) => p.text.replace(/\n/g, ' ')).join(' ');
        continue;
      }
      const off = /<a:off\b[^>]*>/.exec(sp)?.[0] ?? '';
      const bullets = phType === 'body' || phType === 'obj';
      blocks.push({
        y: num(attr(off, 'y')),
        x: num(attr(off, 'x')),
        lines: ps.flatMap((p) => p.text.split('\n').map((t, k) => (bullets && k === 0 ? `${'  '.repeat(Math.min(p.level, 3))}- ${t}` : t))),
      });
    }
    // Bảng (a:tbl): mỗi hàng một dòng, các ô cách nhau bởi " | ".
    for (const m of xml.matchAll(/<p:graphicFrame>([\s\S]*?)<\/p:graphicFrame>/g)) {
      const rows = [...m[1]!.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)].map((tr) =>
        [...tr[1]!.matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)].map((tc) => paragraphs(tc[1]!).map((p) => p.text).join(' ')).join(' | '),
      );
      if (rows.length) {
        const off = /<a:off\b[^>]*>/.exec(m[1]!)?.[0] ?? '';
        blocks.push({ y: num(attr(off, 'y')), x: num(attr(off, 'x')), lines: rows.filter((x) => x.replace(/[ |]/g, '')) });
      }
    }
    // Thứ tự đọc: từ trên xuống, trái sang phải.
    blocks.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines = blocks.flatMap((b) => b.lines);
    if (!title && lines.length) title = lines.shift()!.replace(/^\s*- /, '');

    const pictures: PptxPicture[] = [];
    for (const m of xml.matchAll(/<p:pic>([\s\S]*?)<\/p:pic>/g)) {
      const rid = /<a:blip\b[^>]*\sr:embed="([^"]+)"/.exec(m[1]!)?.[1];
      const target = rid ? r.get(rid)?.target : undefined;
      if (!target) continue;
      const f = zip.file(target);
      if (!f) continue;
      const size = (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
      if (size > MEDIA_MAX_BYTES) continue;
      const buf = await f.async('nodebuffer');
      const mime = buf.length <= MEDIA_MAX_BYTES ? mediaMime(buf) : null;
      if (!mime) continue; // EMF/WMF/SVG/GIF…: không hiển thị được trong slide
      const ext = /<a:ext\b[^>]*>/.exec(m[1]!)?.[0] ?? '';
      pictures.push({ data: buf, mime, area: num(attr(ext, 'cx')) * num(attr(ext, 'cy')) });
    }
    pictures.sort((a, b) => b.area - a.area);

    let notes = '';
    const notesPart = [...r.values()].find((x) => x.type.endsWith('/notesSlide'))?.target;
    const nxml = notesPart ? await readEntry(zip, notesPart) : null;
    if (nxml) {
      for (const m of nxml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)) {
        const ph = /<p:ph\b[^>]*>/.exec(m[1]!)?.[0];
        if (!ph || attr(ph, 'type') !== 'body') continue;
        const tx = /<p:txBody>([\s\S]*?)<\/p:txBody>/.exec(m[1]!)?.[1] ?? '';
        notes = paragraphs(tx).map((p) => p.text).join('\n');
      }
    }
    slides.push({
      number: i + 1,
      hidden,
      title: title.slice(0, 300),
      subtitle: subtitle.slice(0, 500),
      body: lines.join('\n').slice(0, 5000),
      notes: notes.slice(0, 10000),
      isTitleSlide: (hasCenterTitle || !!subtitle) && lines.length === 0,
      pictures,
    });
  }
  return { slides, totalSlides: parts.length, truncated: parts.length > PPTX_MAX_SLIDES };
}

/** Slide của ứng dụng dựng từ nội dung .pptx khi máy không có phần mềm chuyển đổi (chỉ giữ chữ, ảnh, ghi chú). */
export async function structuralSlides(info: PptxInfo, saveImage: (p: PptxPicture) => Promise<string>) {
  const out: Record<string, unknown>[] = [];
  for (const s of info.slides.filter((x) => !x.hidden)) {
    const base = { title: s.title || `Slide ${s.number}`, notes: s.notes };
    if (s.isTitleSlide) out.push({ ...base, layout: 'title', subtitle: s.subtitle });
    else if (s.pictures[0]) out.push({ ...base, layout: 'image', imageId: await saveImage(s.pictures[0]), body: [s.subtitle, s.body].filter(Boolean).join('\n') });
    else out.push({ ...base, layout: 'content', body: [s.subtitle, s.body].filter(Boolean).join('\n') });
  }
  return out;
}

function run(file: string, args: string[], timeout: number): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, _out, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === 'number' ? ((err as unknown as { code: number }).code) : -1) : 0;
      resolve({ code, stderr: String(stderr ?? '').trim() || (err && code === -1 ? err.message : '') });
    });
  });
}

/** Tìm LibreOffice trên máy (đường dẫn cài mặc định + PATH). */
export function findSoffice(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string | null {
  const cands: string[] = [];
  if (platform === 'win32') {
    for (const pf of [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, 'C:\\Program Files', 'C:\\Program Files (x86)'])
      if (pf) cands.push(join(pf, 'LibreOffice', 'program', 'soffice.exe'));
  } else if (platform === 'darwin') {
    cands.push('/Applications/LibreOffice.app/Contents/MacOS/soffice');
  }
  for (const dir of (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean))
    for (const n of platform === 'win32' ? ['soffice.exe'] : ['soffice', 'libreoffice']) cands.push(join(dir, n));
  return cands.find((c) => existsSync(c)) ?? null;
}

/** Mã PowerShell: mở bài bằng PowerPoint (chỉ đọc, không hiện cửa sổ) và lưu thành PDF. Thoát 3 = máy không có PowerPoint. */
export const POWERPOINT_PS1 = `param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
try { $app = New-Object -ComObject PowerPoint.Application } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }
$code = 0
try {
  # Open(FileName, ReadOnly=msoTrue, Untitled=msoFalse, WithWindow=msoFalse)
  $pres = $app.Presentations.Open($In, -1, 0, 0)
  try { $pres.SaveAs($Out, 32) } finally { $pres.Close() }   # 32 = ppSaveAsPDF
} catch { [Console]::Error.WriteLine($_.Exception.Message); $code = 4 }
finally {
  try { if ($app.Presentations.Count -eq 0) { $app.Quit() } } catch {}
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
exit $code
`;

export interface ConvertResult { method: Converter | null; pdf: Buffer | null; tried: { method: Converter; ok: boolean; detail: string }[] }

/**
 * Chuyển bài PowerPoint sang PDF bằng phần mềm có trên máy, theo thứ tự ưu tiên.
 * Làm việc trên bản sao trong thư mục tạm (tên ASCII) để không khóa tệp của giáo viên và tránh lỗi đường dẫn có dấu.
 */
export async function convertToPdf(file: string, converters: Converter[] = ALL_CONVERTERS, platform = process.platform): Promise<ConvertResult> {
  const tried: ConvertResult['tried'] = [];
  const dir = await mkdtemp(join(tmpdir(), 'edu-pptx-'));
  try {
    const ext = extname(file).toLowerCase() === '.ppt' ? '.ppt' : '.pptx';
    const input = join(dir, `bai-giang${ext}`);
    await copyFile(file, input);
    for (const c of converters) {
      if (c === 'powerpoint') {
        if (platform !== 'win32') {
          tried.push({ method: c, ok: false, detail: 'chỉ có trên Windows' });
          continue;
        }
        const ps1 = join(dir, 'export.ps1');
        // BOM UTF-8 để Windows PowerShell 5.1 đọc đúng chú thích/chuỗi có dấu.
        await writeFile(ps1, '\ufeff' + POWERPOINT_PS1, 'utf8');
        const out = join(dir, 'powerpoint.pdf');
        const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-In', input, '-Out', out], CONVERT_TIMEOUT_MS);
        if (r.code === 0 && existsSync(out)) {
          tried.push({ method: c, ok: true, detail: 'đã chuyển' });
          return { method: c, pdf: await readFile(out), tried };
        }
        tried.push({ method: c, ok: false, detail: r.code === 3 ? 'máy không có Microsoft PowerPoint' : `lỗi (${r.code}): ${r.stderr.slice(0, 300)}` });
      } else {
        const soffice = findSoffice(process.env, platform);
        if (!soffice) {
          tried.push({ method: c, ok: false, detail: 'máy không có LibreOffice' });
          continue;
        }
        const profile = join(dir, 'lo-profile');
        const r = await run(soffice, ['--headless', '--norestore', '--nologo', `-env:UserInstallation=${pathToFileURL(profile).href}`, '--convert-to', 'pdf', '--outdir', dir, input], CONVERT_TIMEOUT_MS);
        const out = join(dir, 'bai-giang.pdf');
        if (existsSync(out) && (await stat(out)).size > 0) {
          tried.push({ method: c, ok: true, detail: 'đã chuyển' });
          return { method: c, pdf: await readFile(out), tried };
        }
        tried.push({ method: c, ok: false, detail: `lỗi (${r.code}): ${r.stderr.slice(0, 300)}` });
      }
    }
    return { method: null, pdf: null, tried };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export type ImportResult =
  | { kind: 'pdf'; fileName: string; method: Converter | 'pdf'; data: Uint8Array; slides: Omit<PptxSlide, 'pictures'>[] | null; totalSlides: number; truncated: boolean; tried: ConvertResult['tried'] }
  | { kind: 'slides'; fileName: string; method: 'text'; slides: Record<string, unknown>[]; totalSlides: number; hiddenSkipped: number; truncated: boolean; tried: ConvertResult['tried'] };

/** Nhập một bài PowerPoint: chuyển sang PDF nếu được, nếu không thì dựng slide từ nội dung tệp. */
export async function importPresentation(file: string, opts: { converters?: Converter[]; saveImage: (p: PptxPicture) => Promise<string>; platform?: NodeJS.Platform }): Promise<ImportResult> {
  const st = await stat(file);
  if (st.size > PPTX_MAX_BYTES) throw new PptxError('Tệp PowerPoint quá lớn (tối đa 200 MB).');
  const fileName = basename(file);
  const isPpt = extname(file).toLowerCase() === '.ppt';
  const data = await readFile(file);
  let info: PptxInfo | null = null;
  // .pptx không đọc được (hỏng, có mật khẩu): báo ngay, không mở bằng PowerPoint (có thể hiện hộp thoại hỏi mật khẩu).
  if (!isPpt) info = await readPptx(data);
  else if (!data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    throw new PptxError('Tệp không phải bài PowerPoint (.ppt) hợp lệ.');
  }
  if (info && info.totalSlides === 0) throw new PptxError('Bài PowerPoint không có slide nào.');
  const conv = await convertToPdf(file, opts.converters ?? ALL_CONVERTERS, opts.platform);
  if (conv.pdf) {
    return {
      kind: 'pdf',
      fileName,
      method: conv.method!,
      data: new Uint8Array(conv.pdf),
      slides: info ? info.slides.map(({ pictures: _p, ...s }) => s) : null,
      totalSlides: info?.totalSlides ?? 0,
      truncated: info?.truncated ?? false,
      tried: conv.tried,
    };
  }
  if (!info) {
    throw new PptxError('Máy chưa có Microsoft PowerPoint hoặc LibreOffice nên không mở được tệp .ppt (định dạng cũ). Hãy lưu bài thành .pptx hoặc PDF rồi nhập lại.');
  }
  const slides = await structuralSlides(info, opts.saveImage);
  if (!slides.length) throw new PptxError('Mọi slide trong bài đều đang bị ẩn.');
  return { kind: 'slides', fileName, method: 'text', slides, totalSlides: info.totalSlides, hiddenSkipped: info.slides.filter((s) => s.hidden).length, truncated: info.truncated, tried: conv.tried };
}
