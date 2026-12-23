import { randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Mã ghép nối 6 số (chế độ máy này): ứng dụng giáo viên hiện mã, PowerPoint Add-in nhập mã để đăng nhập tài khoản
 * giáo viên của máy mà không cần biết mật khẩu (mật khẩu do ứng dụng tự sinh, cất trong safeStorage).
 * Mã dùng một lần, hết hạn sau 10 phút, sai 5 lần thì hủy.
 */
export class PairingStore {
  private cur: { code: string; expiresAt: number; failures: number } | null = null;
  constructor(private ttlMs = 10 * 60_000, private maxFailures = 5) {}

  issue(): { code: string; expiresAt: Date } {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    this.cur = { code, expiresAt: Date.now() + this.ttlMs, failures: 0 };
    return { code, expiresAt: new Date(this.cur.expiresAt) };
  }

  /** 'ok' (mã bị hủy sau khi dùng), 'none' (chưa có mã/hết hạn/đã hủy), 'bad' (sai). */
  consume(code: string): 'ok' | 'none' | 'bad' {
    const c = this.cur;
    if (!c || Date.now() > c.expiresAt) {
      this.cur = null;
      return 'none';
    }
    const a = Buffer.from(code.padEnd(6).slice(0, 6));
    const ok = /^\d{6}$/.test(code) && timingSafeEqual(a, Buffer.from(c.code));
    if (ok) {
      this.cur = null;
      return 'ok';
    }
    if (++c.failures >= this.maxFailures) this.cur = null;
    return 'bad';
  }
}
