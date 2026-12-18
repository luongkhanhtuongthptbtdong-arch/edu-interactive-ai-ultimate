import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, unlink } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { z } from 'zod';
import { extractDocument } from './doc-extract.js';
import type { LocalDb } from './local-db.js';

/** Định dạng cho phép (danh sách trắng — không nhận tệp thực thi/script). */
export const LIBRARY_KINDS = {
  document: ['.pdf', '.docx', '.pptx', '.txt', '.md', '.doc', '.ppt', '.xlsx', '.xls', '.odt', '.odp'],
  image: ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'],
  video: ['.mp4', '.webm', '.mov', '.mkv', '.avi'],
  audio: ['.mp3', '.wav', '.m4a', '.ogg'],
  other: ['.zip', '.ggb', '.html'],
} as const;
export type LibraryKind = keyof typeof LIBRARY_KINDS;
const TEXT_EXT = new Set(['.pdf', '.docx', '.pptx', '.txt', '.md']);
export const MAX_LIBRARY_FILE = 500 * 1024 * 1024;
const MAX_TEXT = 200_000;

export function kindOf(file: string): LibraryKind | null {
  const ext = extname(file).toLowerCase();
  for (const [k, list] of Object.entries(LIBRARY_KINDS)) if ((list as readonly string[]).includes(ext)) return k as LibraryKind;
  return null;
}

/** Bỏ dấu tiếng Việt, giữ nguyên độ dài chuỗi (mỗi ký tự → một ký tự) để ánh xạ vị trí trích đoạn. */
export function fold(s: string): string {
  let out = '';
  for (const ch of s) {
    const base = ch.normalize('NFD')[0] ?? ch;
    const c = base === 'đ' || base === 'Đ' ? 'd' : base.toLowerCase();
    out += c.length === ch.length ? c : ch.toLowerCase().slice(0, ch.length).padEnd(ch.length, ' ');
  }
  return out;
}

const now = () => new Date().toISOString();

export const libraryMetaSchema = z.object({
  title: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(80).default(''),
  grade: z.number().int().min(1).max(12).nullable().default(null),
  topic: z.string().trim().max(300).default(''),
  tags: z.string().trim().max(500).default(''),
  note: z.string().trim().max(2000).default(''),
});
export type LibraryMeta = z.infer<typeof libraryMetaSchema>;

export const libraryFilterSchema = z.object({
  q: z.string().max(200).optional(),
  kind: z.enum(['document', 'image', 'video', 'audio', 'other']).optional(),
  subject: z.string().max(80).optional(),
  grade: z.number().int().min(1).max(12).optional(),
  limit: z.number().int().min(1).max(500).default(200),
});

interface Row {
  rowid: number;
  id: string;
  title: string;
  kind: LibraryKind;
  subject: string;
  grade: number | null;
  topic: string;
  tags: string;
  note: string;
  file_name: string;
  stored_name: string;
  size: number;
  sha256: string;
  text: string;
  text_source: 'none' | 'extract' | 'ocr' | 'manual';
  text_info: string;
  created_at: string;
  updated_at: string;
}

export interface LibraryItem {
  id: string;
  title: string;
  kind: LibraryKind;
  subject: string;
  grade: number | null;
  topic: string;
  tags: string;
  note: string;
  fileName: string;
  size: number;
  textSource: Row['text_source'];
  textChars: number;
  textInfo: string;
  snippet?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImportResult {
  added: LibraryItem[];
  skipped: { fileName: string; reason: string }[];
}

const toItem = (r: Row, snippet?: string): LibraryItem => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  subject: r.subject,
  grade: r.grade,
  topic: r.topic,
  tags: r.tags,
  note: r.note,
  fileName: r.file_name,
  size: r.size,
  textSource: r.text_source,
  textChars: r.text.length,
  textInfo: r.text_info,
  snippet,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Từ khóa → truy vấn FTS4: mỗi từ là tiền tố, tất cả đều phải có (AND). */
function ftsQuery(q: string): string | null {
  const words = fold(q)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0)
    .slice(0, 12);
  return words.length ? words.map((w) => `${w}*`).join(' ') : null;
}

function makeSnippet(text: string, q: string): string | undefined {
  if (!text) return undefined;
  const folded = fold(text);
  const words = fold(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let pos = -1;
  for (const w of words) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
    const m = re.exec(folded);
    if (m) {
      pos = m.index + m[1]!.length;
      break;
    }
  }
  if (pos < 0) return undefined;
  const start = Math.max(0, pos - 60);
  const end = Math.min(text.length, pos + 140);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
}

/** Thư viện học liệu cục bộ: tệp sao chép vào thư mục riêng của ứng dụng, thông tin + chữ trong SQLite. */
export class LibraryStore {
  constructor(
    private db: LocalDb,
    private dir: string,
  ) {}

  private row(id: string): Row {
    const r = this.db.all<Row>('SELECT rowid, * FROM library_items WHERE id = ?', [id])[0];
    if (!r) throw new Error('Không tìm thấy học liệu.');
    return r;
  }

  private ftsBody(r: Pick<Row, 'title' | 'subject' | 'topic' | 'tags' | 'note' | 'file_name' | 'text'>) {
    return fold([r.title, r.subject, r.topic, r.tags, r.note, r.file_name, r.text].join('\n'));
  }

  async importFiles(paths: string[], meta: Partial<LibraryMeta> = {}): Promise<ImportResult> {
    const added: LibraryItem[] = [];
    const skipped: ImportResult['skipped'] = [];
    await mkdir(this.dir, { recursive: true });
    for (const p of paths.slice(0, 100)) {
      const fileName = basename(p);
      try {
        const kind = kindOf(p);
        if (!kind) throw new Error('Định dạng không được hỗ trợ');
        const st = await stat(p);
        if (!st.isFile()) throw new Error('Không phải tệp');
        if (st.size > MAX_LIBRARY_FILE) throw new Error('Tệp lớn hơn 500 MB');
        const sha256 = createHash('sha256').update(await readFile(p)).digest('hex');
        const dup = this.db.all<{ title: string }>('SELECT title FROM library_items WHERE sha256 = ?', [sha256])[0];
        if (dup) throw new Error(`Đã có trong thư viện ("${dup.title}")`);

        let text = '';
        let textSource: Row['text_source'] = 'none';
        let textInfo = '';
        const ext = extname(p).toLowerCase();
        if (TEXT_EXT.has(ext)) {
          try {
            const d = await extractDocument(p);
            text = d.text;
            textSource = 'extract';
            textInfo = d.warning ?? (d.truncated ? `Chỉ lưu ${d.text.length.toLocaleString('vi-VN')}/${d.chars.toLocaleString('vi-VN')} ký tự để tìm kiếm` : '');
          } catch (e) {
            textInfo = `Không đọc được chữ: ${(e as Error).message}`;
          }
        } else if (kind === 'image') textInfo = 'Ảnh: dùng "Nhận dạng chữ (OCR)" để tìm kiếm theo nội dung.';

        const id = randomUUID();
        const storedName = `${id}${ext}`;
        await copyFile(p, join(this.dir, storedName));
        const m = libraryMetaSchema.parse({ title: meta.title || fileName.replace(/\.[^.]+$/, ''), ...meta });
        const t = now();
        const r: Omit<Row, 'rowid'> = {
          id, title: m.title, kind, subject: m.subject, grade: m.grade, topic: m.topic, tags: m.tags, note: m.note,
          file_name: fileName, stored_name: storedName, size: st.size, sha256, text: text.slice(0, MAX_TEXT), text_source: textSource,
          text_info: textInfo, created_at: t, updated_at: t,
        };
        this.db.tx((run) => {
          run(
            `INSERT INTO library_items (id, title, kind, subject, grade, topic, tags, note, file_name, stored_name, size, sha256, text, text_source, text_info, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [r.id, r.title, r.kind, r.subject, r.grade, r.topic, r.tags, r.note, r.file_name, r.stored_name, r.size, r.sha256, r.text, r.text_source, r.text_info, r.created_at, r.updated_at],
          );
          run('INSERT INTO library_fts (docid, body) VALUES ((SELECT rowid FROM library_items WHERE id = ?), ?)', [id, this.ftsBody(r)]);
        });
        added.push(toItem(this.row(id)));
      } catch (e) {
        skipped.push({ fileName, reason: (e as Error).message });
      }
    }
    return { added, skipped };
  }

  list(filter: unknown = {}): LibraryItem[] {
    const f = libraryFilterSchema.parse(filter);
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (f.kind) {
      where.push('i.kind = ?');
      params.push(f.kind);
    }
    if (f.subject) {
      where.push('i.subject = ?');
      params.push(f.subject);
    }
    if (f.grade) {
      where.push('i.grade = ?');
      params.push(f.grade);
    }
    const fq = f.q ? ftsQuery(f.q) : null;
    if (fq) {
      where.push('i.rowid IN (SELECT docid FROM library_fts WHERE library_fts MATCH ?)');
      params.push(fq);
    }
    const rows = this.db.all<Row>(
      `SELECT i.rowid, i.* FROM library_items i ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.updated_at DESC LIMIT ${f.limit}`,
      params,
    );
    return rows.map((r) => toItem(r, f.q ? makeSnippet(r.text, f.q) : undefined));
  }

  facets() {
    return {
      subjects: this.db.all<{ subject: string }>("SELECT DISTINCT subject FROM library_items WHERE subject <> '' ORDER BY subject").map((r) => r.subject),
      count: this.db.all<{ n: number }>('SELECT count(*) AS n FROM library_items')[0]?.n ?? 0,
    };
  }

  get(id: string) {
    const r = this.row(id);
    return { ...toItem(r), text: r.text };
  }

  update(id: string, meta: unknown) {
    const m = libraryMetaSchema.parse(meta);
    const r = this.row(id);
    const next = { ...r, ...m, updated_at: now() };
    this.db.tx((run) => {
      run('UPDATE library_items SET title=?, subject=?, grade=?, topic=?, tags=?, note=?, updated_at=? WHERE id=?', [
        next.title, next.subject, next.grade, next.topic, next.tags, next.note, next.updated_at, id,
      ]);
      run('UPDATE library_fts SET body = ? WHERE docid = ?', [this.ftsBody(next), r.rowid]);
    });
    return toItem(this.row(id));
  }

  /** Lưu chữ nhận dạng (OCR) hoặc giáo viên tự nhập để tìm kiếm. */
  setText(id: string, text: unknown, source: unknown, info = '') {
    const t = z.string().max(MAX_TEXT).parse(text);
    const src = z.enum(['ocr', 'manual']).parse(source);
    const r = this.row(id);
    this.db.tx((run) => {
      run('UPDATE library_items SET text=?, text_source=?, text_info=?, updated_at=? WHERE id=?', [t, src, info, now(), id]);
      run('UPDATE library_fts SET body = ? WHERE docid = ?', [this.ftsBody({ ...r, text: t }), r.rowid]);
    });
    return toItem(this.row(id));
  }

  /** Đường dẫn tệp đã lưu (chỉ trong thư mục thư viện). */
  filePath(id: string): string {
    return join(this.dir, this.row(id).stored_name);
  }

  async delete(id: string) {
    const r = this.row(id);
    this.db.tx((run) => {
      run('DELETE FROM library_fts WHERE docid = ?', [r.rowid]);
      run('DELETE FROM library_items WHERE id = ?', [id]);
    });
    await unlink(join(this.dir, r.stored_name)).catch(() => undefined);
  }
}
