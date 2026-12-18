import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/lib/password.js';

describe('mật khẩu Argon2id (WebAssembly)', () => {
  it('băm và kiểm tra đúng/sai', async () => {
    const h = await hashPassword('Giáo viên 123');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, 'Giáo viên 123')).toBe(true);
    expect(await verifyPassword(h, 'Giáo viên 124')).toBe(false);
    expect(await verifyPassword('không-phải-hash', 'x')).toBe(false);
  });
  it('vẫn nhận hash do thư viện argon2 (module gốc) tạo trước đây', async () => {
    // Sinh bởi argon2@0.45 với cùng tham số, mật khẩu "Mật khẩu-Thử 123".
    const legacy = '$argon2id$v=19$m=19456,t=2,p=1$swcR7j0PsrAsbPZaFtKMkg$Tt4eNbzEe4BZWDmqJJzUAGiaWk4gA7RjMR3wWp3enT0';
    expect(await verifyPassword(legacy, 'Mật khẩu-Thử 123')).toBe(true);
    expect(await verifyPassword(legacy, 'Mật khẩu-Thử 124')).toBe(false);
  });
});
