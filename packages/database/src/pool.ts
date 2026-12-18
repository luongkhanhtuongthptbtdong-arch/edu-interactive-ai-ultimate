/* eslint-disable @typescript-eslint/no-explicit-any -- giữ kiểu hàng mặc định `any` như thư viện pg để mã hiện có không đổi. */
import pg from 'pg';

/** Kết quả truy vấn tối thiểu mà mã máy chủ dùng (tương thích `pg`). */
export interface DbQueryResult<R = any> {
  rows: R[];
  rowCount: number | null;
}

export interface DbClient {
  query<R = any>(text: string, values?: unknown[]): Promise<DbQueryResult<R>>;
  release(): void;
}

/**
 * Giao diện CSDL dùng chung: PostgreSQL thật (máy chủ trường, qua `pg`) hoặc PostgreSQL nhúng
 * (chế độ lớp học trên máy giáo viên, xem pglite.ts).
 */
export interface Db {
  query<R = any>(text: string, values?: unknown[]): Promise<DbQueryResult<R>>;
  connect(): Promise<DbClient>;
  end(): Promise<void>;
}

export function createPool(connectionString: string, max = 10): Db {
  const pool = new pg.Pool({ connectionString, max, idleTimeoutMillis: 30_000 });
  pool.on('error', (err) => {
    // Lỗi kết nối nhàn rỗi: ghi log, không làm sập tiến trình.
    console.error('[db] idle client error:', err.message);
  });
  return {
    query: <R,>(text: string, values?: unknown[]) => pool.query<any>(text, values) as Promise<DbQueryResult<R>>,
    connect: async () => {
      const c = await pool.connect();
      return { query: <R,>(text: string, values?: unknown[]) => c.query<any>(text, values) as Promise<DbQueryResult<R>>, release: () => c.release() };
    },
    end: () => pool.end(),
  };
}

export async function withTransaction<T>(db: Db, fn: (c: DbClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
