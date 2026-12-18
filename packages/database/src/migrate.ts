import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './pool.js';

/**
 * Thư mục migration: biến EDU_MIGRATIONS_DIR, hoặc ./migrations cạnh file bundle (bản build server),
 * hoặc ../migrations (chạy từ mã nguồn).
 */
export const MIGRATIONS_DIR =
  process.env.EDU_MIGRATIONS_DIR ??
  [new URL('./migrations', import.meta.url), new URL('../migrations', import.meta.url)].map((u) => fileURLToPath(u)).find((d) => existsSync(d)) ??
  fileURLToPath(new URL('../migrations', import.meta.url));

/** Chạy các migration SQL theo thứ tự tên file, mỗi file trong một transaction, có advisory lock. */
export async function migrate(db: Db, dir = MIGRATIONS_DIR, log: (m: string) => void = console.log): Promise<string[]> {
  const client = await db.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(72031001)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(join(dir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} thất bại: ${(err as Error).message}`, { cause: err });
      }
      applied.push(file);
      log(`[migrate] applied ${file}`);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(72031001)').catch(() => undefined);
    client.release();
  }
  return applied;
}
