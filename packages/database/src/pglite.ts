import { PGlite, types, type PGliteOptions, type Results } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Db, DbClient, DbQueryResult } from './pool.js';

/**
 * CSDL nhúng cho "chế độ lớp học trên máy này": PostgreSQL chạy dạng WebAssembly (PGlite) ngay trong ứng dụng,
 * dùng lại nguyên các migration và câu SQL của máy chủ.
 *
 * PGlite chỉ có MỘT kết nối, nên bộ chuyển đổi này giữ khóa độc quyền:
 *  - `db.query()` chờ khóa, chạy một câu rồi nhả;
 *  - `db.connect()` giữ khóa tới khi `release()` (đủ cho BEGIN … COMMIT không bị câu khác chen vào).
 * Kiểu dữ liệu trả về giống thư viện `pg`: bigint/numeric là chuỗi, timestamp là Date, json đã phân tích.
 */
const asString = (v: string) => v;
const PARSERS = {
  [types.INT8]: asString,
  [types.NUMERIC]: asString,
};

class Mutex {
  private tail: Promise<void> = Promise.resolve();
  acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    const ready = this.tail.then(() => release);
    this.tail = this.tail.then(() => next);
    return ready;
  }
}

function toResult<R>(res: Results<R>): DbQueryResult<R> {
  return { rows: res.rows, rowCount: res.affectedRows || res.rows.length };
}

async function run<R>(pg: PGlite, text: string, values?: unknown[]): Promise<DbQueryResult<R>> {
  if (values && values.length) return toResult(await pg.query<R>(text, values));
  // Không tham số: dùng giao thức truy vấn đơn giản (cho phép nhiều câu lệnh, như migration).
  const all = await pg.exec(text);
  const last = all[all.length - 1] as Results<R> | undefined;
  return last ? toResult(last) : { rows: [], rowCount: 0 };
}

export interface EmbeddedDb extends Db {
  readonly pglite: PGlite;
}

/** Các tệp lõi của PGlite cần có trong thư mục `assetsDir` của bản đóng gói. */
export const PGLITE_ASSET_FILES = ['pglite.wasm', 'initdb.wasm', 'pglite.data', 'pgcrypto.tar.gz'] as const;

/** Thư mục dist của gói @electric-sql/pglite (nguồn để sao chép các tệp lõi khi đóng gói). */
export function pgliteDistDir(): string {
  return dirname(createRequire(import.meta.url).resolve('@electric-sql/pglite'));
}

type WasmModule = NonNullable<PGliteOptions['pgliteWasmModule']>;
// Thư viện kiểu của gói không gồm DOM/WebAssembly: lấy hàm compile có sẵn của Node.
const compileWasm = (bytes: Uint8Array) =>
  (globalThis as unknown as { WebAssembly: { compile(b: Uint8Array): Promise<WasmModule> } }).WebAssembly.compile(bytes);

async function assetOptions(assetsDir: string) {
  const file = (n: string) => join(assetsDir, n);
  const [pgWasm, initWasm, data] = await Promise.all([readFile(file('pglite.wasm')), readFile(file('initdb.wasm')), readFile(file('pglite.data'))]);
  return {
    pgliteWasmModule: await compileWasm(pgWasm),
    initdbWasmModule: await compileWasm(initWasm),
    fsBundle: new Blob([data]),
    extensions: { pgcrypto: { name: 'pgcrypto', setup: async () => ({ bundlePath: pathToFileURL(file('pgcrypto.tar.gz')) }) } },
  };
}

/**
 * Mở (hoặc tạo) CSDL nhúng. `dataDir` undefined => chỉ trong bộ nhớ (kiểm thử).
 * `assetsDir`: nạp lõi WASM từ thư mục này (ứng dụng đã đóng gói) thay vì từ node_modules.
 */
export async function createEmbeddedDb(dataDir?: string, assetsDir?: string): Promise<EmbeddedDb> {
  const assets = assetsDir ? await assetOptions(assetsDir) : { extensions: { pgcrypto } };
  const pg = await PGlite.create({ dataDir, parsers: PARSERS, ...assets });
  const lock = new Mutex();
  let closed = false;
  const db: EmbeddedDb = {
    pglite: pg,
    async query<R = Record<string, unknown>>(text: string, values?: unknown[]) {
      const release = await lock.acquire();
      try {
        return await run<R>(pg, text, values);
      } finally {
        release();
      }
    },
    async connect(): Promise<DbClient> {
      const release = await lock.acquire();
      let released = false;
      return {
        query: <R = Record<string, unknown>>(text: string, values?: unknown[]) => run<R>(pg, text, values),
        release: () => {
          if (released) return;
          released = true;
          release();
        },
      };
    },
    async end() {
      if (closed) return;
      closed = true;
      const release = await lock.acquire();
      try {
        await pg.close();
      } finally {
        release();
      }
    },
  };
  return db;
}
