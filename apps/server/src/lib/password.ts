import { randomBytes } from 'node:crypto';
import { argon2Verify, argon2id } from 'hash-wasm';

// Argon2id theo khuyến nghị OWASP: m=19 MiB, t=2, p=1. Cài đặt WebAssembly (không cần module gốc), nên chạy được cả
// trong ứng dụng Windows ở chế độ lớp học trên máy này. Định dạng PHC ($argon2id$v=19$...) giống hệt thư viện argon2
// trước đây: mật khẩu đã lưu vẫn đăng nhập được.
const PARAMS = { iterations: 2, parallelism: 1, memorySize: 19456, hashLength: 32 } as const;

export const hashPassword = (password: string) =>
  argon2id({ ...PARAMS, password, salt: randomBytes(16), outputType: 'encoded' });

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash });
  } catch {
    return false;
  }
}

/** Hash giả dùng để so sánh khi email không tồn tại — tránh lộ thông tin qua thời gian phản hồi. */
let dummy: Promise<string> | null = null;
export const dummyHash = () => (dummy ??= hashPassword('dummy-password-for-timing-1'));
