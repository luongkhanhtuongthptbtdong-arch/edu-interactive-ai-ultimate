import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

/**
 * CSDL SQLite cục bộ (sql.js/WASM — không cần biên dịch native trên Windows).
 * Ghi file nguyên tử (ghi tạm rồi rename) sau mỗi thay đổi.
 */
export class LocalDb {
  private constructor(private db: Database, private file: string) {}

  static async open(file: string, wasmPath: string): Promise<LocalDb> {
    const SQL: SqlJsStatic = await initSqlJs({ locateFile: () => wasmPath });
    let db: Database;
    try {
      db = existsSync(file) ? new SQL.Database(readFileSync(file)) : new SQL.Database();
    } catch {
      // File hỏng: giữ bản sao để kiểm tra, tạo CSDL mới.
      renameSync(file, `${file}.corrupt-${Date.now()}`);
      db = new SQL.Database();
    }
    const ldb = new LocalDb(db, file);
    ldb.migrate();
    return ldb;
  }

  private migrate() {
    this.db.run(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    let v = Number(this.getMeta('schema_version') ?? '0');
    if (v < 1) v = 1;
    if (v < 2) {
      // Giai đoạn 2: giáo án và ngân hàng câu hỏi lưu cục bộ (dùng được khi offline).
      this.db.run(`CREATE TABLE IF NOT EXISTS lesson_plans (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL, grade INTEGER NOT NULL, topic TEXT NOT NULL,
          content TEXT NOT NULL, source TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS questions (
          id TEXT PRIMARY KEY, subject TEXT NOT NULL, grade INTEGER NOT NULL, chapter TEXT NOT NULL DEFAULT '', lesson TEXT NOT NULL DEFAULT '',
          type TEXT NOT NULL, level TEXT NOT NULL, stem TEXT NOT NULL, data TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS questions_filter_idx ON questions (subject, grade, chapter, level, type);`);
      v = 2;
    }
    if (v < 3) {
      // Giai đoạn 3: thư viện học liệu. Tệp nằm trong thư mục userData/library; nội dung chữ để tìm kiếm FTS4
      // (lưu dạng bỏ dấu để tìm "tam giac" ra "tam giác").
      this.db.run(`CREATE TABLE IF NOT EXISTS library_items (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', grade INTEGER,
          topic TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
          file_name TEXT NOT NULL, stored_name TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL UNIQUE,
          text TEXT NOT NULL DEFAULT '', text_source TEXT NOT NULL DEFAULT 'none', text_info TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS library_filter_idx ON library_items (kind, subject, grade);
        CREATE VIRTUAL TABLE IF NOT EXISTS library_fts USING fts4(body);`);
      v = 3;
    }
    if (v < 4) {
      // Giai đoạn 4: bài trình chiếu (nội dung slide lưu JSON đã kiểm tra bằng deckSchema).
      this.db.run(`CREATE TABLE IF NOT EXISTS decks (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', grade INTEGER,
          slide_count INTEGER NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`);
      v = 4;
    }
    this.setMeta('schema_version', String(v));
    this.flush();
  }

  private getMeta(key: string): string | null {
    const st = this.db.prepare('SELECT value FROM local_meta WHERE key = ?');
    try {
      st.bind([key]);
      return st.step() ? String(st.get()[0]) : null;
    } finally {
      st.free();
    }
  }
  private setMeta(key: string, value: string) {
    this.db.run('INSERT INTO local_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  }

  get<T = unknown>(key: string): T | null {
    const st = this.db.prepare('SELECT value FROM kv WHERE key = ?');
    try {
      st.bind([key]);
      if (!st.step()) return null;
      return JSON.parse(String(st.get()[0])) as T;
    } catch {
      return null;
    } finally {
      st.free();
    }
  }

  set(key: string, value: unknown) {
    this.db.run(
      "INSERT INTO kv (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      [key, JSON.stringify(value)],
    );
    this.flush();
  }

  delete(key: string) {
    this.db.run('DELETE FROM kv WHERE key = ?', [key]);
    this.flush();
  }

  all<T = Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T[] {
    const st = this.db.prepare(sql);
    try {
      st.bind(params);
      const rows: T[] = [];
      while (st.step()) rows.push(st.getAsObject() as T);
      return rows;
    } finally {
      st.free();
    }
  }

  /** Thực thi trong transaction và ghi file một lần. */
  tx(fn: (run: (sql: string, params?: (string | number | null)[]) => void) => void) {
    this.db.run('BEGIN');
    try {
      fn((sql, params = []) => this.db.run(sql, params));
      this.db.run('COMMIT');
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    }
    this.flush();
  }

  private flush() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, Buffer.from(this.db.export()));
    renameSync(tmp, this.file);
  }

  close() {
    this.flush();
    this.db.close();
  }
}
