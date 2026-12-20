import http from 'node:http';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import { createEmbeddedDb, migrate, type EmbeddedDb } from '@edu/database';
import { LeaseSigner } from '@edu/license';
import { loadConfig } from '../config.js';
import { createApp } from '../app.js';
import { TokenService } from '../lib/tokens.js';
import { SecretBox } from '../lib/secret-box.js';
import { hashPassword } from '../lib/password.js';
import { LiveBus } from '../live/bus.js';
import { attachLiveHub } from '../live/ws-hub.js';
import { startRetentionJob } from '../live/retention.js';
import { lanAddresses, type LanAddress } from './lan.js';

export { lanAddresses, type LanAddress };

/** Email cố định của tài khoản giáo viên duy nhất trên máy (không phải địa chỉ thật, không gửi đi đâu). */
export const LOCAL_TEACHER_EMAIL = 'giaovien@may-nay.local';

export interface LocalServerOptions {
  /** Thư mục dữ liệu CSDL nhúng. Không đặt => chỉ trong bộ nhớ (kiểm thử). */
  dataDir?: string;
  /** Thư mục chứa pglite.wasm, initdb.wasm, pglite.data, pgcrypto.tar.gz (bản đóng gói). */
  pgliteAssetsDir?: string;
  migrationsDir?: string;
  studentWebDir?: string;
  /** Cổng ưu tiên (mặc định 8787). Bận => thử tối đa 10 cổng kế tiếp. 0 => cổng ngẫu nhiên. */
  port?: number;
  host?: string;
  /** Bí mật ký access token (≥32 ký tự), giữ cố định giữa các lần mở ứng dụng. */
  jwtSecret: string;
  /** 32 byte base64 để mã hóa API key AI trong CSDL nhúng. */
  aiKeysEncryptionKey: string;
  /** Địa chỉ IP do giáo viên chọn (khi máy có nhiều mạng). Trả undefined => tự chọn. */
  preferredAddress?: () => string | undefined;
  log?: (msg: string) => void;
  /** Chỉ dùng kiểm thử (máy chủ AI giả lập); bản cài không truyền tùy chọn này. */
  openaiBaseUrl?: string;
}

export interface LocalServer {
  readonly port: number;
  /** Địa chỉ ứng dụng giáo viên gọi API (chính máy này). */
  readonly localUrl: string;
  readonly db: EmbeddedDb;
  /** Địa chỉ học sinh mở (http://<IP mạng nội bộ>:<cổng>), undefined nếu máy chưa nối mạng nào. */
  studentBaseUrl(): string | undefined;
  addresses(): LanAddress[];
  /** Tạo (hoặc cập nhật mật khẩu/tên) tài khoản giáo viên của máy. */
  ensureTeacher(fullName: string, password: string): Promise<{ email: string }>;
  close(): Promise<void>;
}

function listen(server: http.Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve((server.address() as AddressInfo).port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

/** Khởi động toàn bộ máy chủ lớp học (API + trang học sinh /join + WebSocket) bên trong tiến trình hiện tại. */
export async function startLocalServer(opts: LocalServerOptions): Promise<LocalServer> {
  const log = opts.log ?? (() => undefined);
  const config = loadConfig({
    NODE_ENV: 'production',
    LOCAL_MODE: 'true',
    DATABASE_URL: 'embedded',
    JWT_SECRET: opts.jwtSecret,
    AI_KEYS_ENCRYPTION_KEY: opts.aiKeysEncryptionKey,
    ALLOW_SELF_REGISTRATION: 'false',
    // Học sinh kết nối thẳng tới laptop (không qua reverse proxy): dùng IP thật của từng điện thoại.
    TRUST_PROXY: 'false',
    ...(opts.studentWebDir ? { STUDENT_WEB_DIR: opts.studentWebDir } : {}),
    // Giới hạn số yêu cầu: chỉ một giáo viên; học sinh có giới hạn riêng theo từng em.
    RATE_LIMIT_PER_MIN: '3000',
    LIVE_JOIN_LIMIT_PER_IP: '200',
    ...(opts.openaiBaseUrl ? { OPENAI_BASE_URL: opts.openaiBaseUrl } : {}),
  });
  const db = await createEmbeddedDb(opts.dataDir, opts.pgliteAssetsDir);
  try {
    await migrate(db, opts.migrationsDir, log);
  } catch (err) {
    await db.end().catch(() => undefined);
    throw err;
  }

  let port = 0;
  const pickAddress = (): { address: string } | undefined => {
    const want = opts.preferredAddress?.();
    // Địa chỉ giáo viên tự chọn được dùng nếu vẫn còn trên máy (kể cả mạng không thuộc dải nội bộ thông dụng).
    if (want && Object.values(os.networkInterfaces()).some((l) => l?.some((i) => i.family === 'IPv4' && !i.internal && i.address === want))) return { address: want };
    return lanAddresses()[0];
  };
  const ctx = {
    config,
    db,
    tokens: new TokenService(config.JWT_SECRET, config.ACCESS_TOKEN_TTL_MIN, config.REFRESH_TOKEN_TTL_DAYS),
    signer: new LeaseSigner(config.licensePrivateKeyPem),
    startedAt: new Date(),
    secretBox: new SecretBox(opts.aiKeysEncryptionKey),
    live: new LiveBus(),
    publicBaseUrl: () => {
      const a = pickAddress();
      return a ? `http://${a.address}:${port}` : undefined;
    },
  };
  const app = createApp(ctx);
  const server = http.createServer(app);
  const hub = attachLiveHub(server, ctx);
  const host = opts.host ?? '0.0.0.0';
  const first = opts.port ?? 8787;
  let lastErr: unknown;
  for (let p = first; p <= (first === 0 ? 0 : first + 10); p++) {
    try {
      port = await listen(server, p, host);
      break;
    } catch (err) {
      lastErr = err;
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') break;
    }
  }
  if (!port) {
    hub.close();
    await db.end().catch(() => undefined);
    const code = (lastErr as NodeJS.ErrnoException | undefined)?.code;
    throw new Error(
      code === 'EADDRINUSE'
        ? `Các cổng ${first}–${first + 10} đều đang bị chương trình khác dùng. Hãy tắt chương trình đó hoặc đổi cổng trong Cài đặt lớp học.`
        : `Không mở được máy chủ lớp học: ${(lastErr as Error | undefined)?.message ?? 'lỗi không rõ'}`,
      { cause: lastErr },
    );
  }
  const stopRetention = startRetentionJob(ctx);
  log(`[local-server] listening on ${host}:${port}`);

  let closed = false;
  return {
    port,
    localUrl: `http://127.0.0.1:${port}`,
    db,
    studentBaseUrl: ctx.publicBaseUrl,
    addresses: () => lanAddresses(),
    async ensureTeacher(fullName, password) {
      const hash = await hashPassword(password);
      const name = fullName.trim().slice(0, 120) || 'Giáo viên';
      await db.query(
        `INSERT INTO users (email, password_hash, full_name, role) VALUES ($1, $2, $3, 'teacher')
         ON CONFLICT (lower(email)) DO UPDATE SET password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name, status = 'active', updated_at = now()`,
        [LOCAL_TEACHER_EMAIL, hash, name],
      );
      // Xóa khóa đăng nhập tạm thời (nếu có) để ứng dụng luôn đăng nhập được tài khoản của chính máy này.
      await db.query('DELETE FROM login_throttle');
      return { email: LOCAL_TEACHER_EMAIL };
    },
    async close() {
      if (closed) return;
      closed = true;
      stopRetention();
      hub.close();
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
      await db.end();
    },
  };
}
