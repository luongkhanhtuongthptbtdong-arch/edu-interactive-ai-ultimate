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
    const v = this.getMeta('schema_version');
    if (!v) this.setMeta('schema_version', '1');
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
