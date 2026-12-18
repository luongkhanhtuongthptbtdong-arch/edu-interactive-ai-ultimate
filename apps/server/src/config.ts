import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET phải dài tối thiểu 32 ký tự'),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().min(1).max(120).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  /** Khóa riêng Ed25519 (PEM) hoặc đường dẫn file — CHỈ nằm trên máy chủ. */
  LICENSE_SIGNING_PRIVATE_KEY: z.string().optional(),
  LICENSE_SIGNING_PRIVATE_KEY_FILE: z.string().optional(),
  /** Số ngày tối đa được dùng ngoại tuyến giữa hai lần xác thực. */
  LICENSE_OFFLINE_GRACE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  ALLOW_SELF_REGISTRATION: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.string().default('loopback'),
  LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(50).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  /** 32 byte base64 để mã hóa API key AI trong CSDL. Thiếu => không thể lưu API key. */
  AI_KEYS_ENCRYPTION_KEY: z.string().optional(),
  /** Tùy chọn: endpoint tương thích (proxy doanh nghiệp, kiểm thử). */
  OPENAI_BASE_URL: z.string().url().optional(),
  GEMINI_BASE_URL: z.string().url().optional(),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(600000).default(180000),
  /** Địa chỉ công khai mà học sinh truy cập (vd. https://edu.truong.vn hoặc http://192.168.1.10:8787) để tạo link/QR vào lớp. */
  PUBLIC_BASE_URL: z.string().url().optional(),
  /** Thư mục bản build của ứng dụng web học sinh (apps/student-web/dist). Không đặt => không phục vụ trang /join. */
  STUDENT_WEB_DIR: z.string().optional(),
  /** Thư mục bản build task pane PowerPoint (apps/powerpoint-addin/dist). Không đặt => dùng thư mục mặc định cạnh máy chủ nếu có. */
  ADDIN_WEB_DIR: z.string().optional(),
  /** GUID của PowerPoint Add-in trong manifest (giữ cố định giữa các lần cập nhật). */
  ADDIN_ID: z.uuid().optional(),
  /** Số ngày giữ dữ liệu phiên học trực tiếp (bài làm, tên học sinh trong phiên) sau khi kết thúc. */
  STUDENT_DATA_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  /** Phiên đang mở quá số giờ này sẽ tự kết thúc. */
  LIVE_SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  /** Giới hạn chung cho /api mỗi phút: tính theo từng tài khoản khi có access token hợp lệ, theo IP khi chưa đăng nhập. */
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(1000000).default(300),
  /** Số lượt vào lớp mỗi phút từ một IP (cả trường thường chung một IP NAT). */
  LIVE_JOIN_LIMIT_PER_IP: z.coerce.number().int().min(1).max(1000000).default(400),
  /**
   * Chế độ lớp học trên máy giáo viên (máy chủ nhúng trong ứng dụng Desktop, một giáo viên duy nhất):
   * bản quyền đã được ứng dụng kiểm tra ngoại tuyến bằng chữ ký; không có Super Admin, không cấp mã bản quyền qua máy chủ.
   */
  LOCAL_MODE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  TLS_CERT_FILE: z.string().optional(),
  TLS_KEY_FILE: z.string().optional(),
});

export type AppConfig = z.infer<typeof envSchema> & { licensePrivateKeyPem: string; corsOrigins: string[] };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // Biến để trống trong .env (vd. `OPENAI_BASE_URL=`) được coi như chưa đặt.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${msg}`);
  }
  const c = parsed.data;
  let pem = c.LICENSE_SIGNING_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!pem && c.LICENSE_SIGNING_PRIVATE_KEY_FILE) pem = readFileSync(c.LICENSE_SIGNING_PRIVATE_KEY_FILE, 'utf8');
  // Chế độ máy này không ký bản quyền: dùng khóa tạm sinh ngẫu nhiên, không lưu, chỉ để khởi tạo đối tượng.
  if (!pem && c.LOCAL_MODE) pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  if (!pem) throw new Error('Thiếu khóa ký bản quyền: đặt LICENSE_SIGNING_PRIVATE_KEY_FILE (chạy `pnpm keys:generate`).');
  return {
    ...c,
    licensePrivateKeyPem: pem,
    corsOrigins: c.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  };
}
