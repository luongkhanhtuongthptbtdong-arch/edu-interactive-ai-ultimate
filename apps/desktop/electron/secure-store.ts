import { safeStorage } from 'electron';
import type { LocalDb } from './local-db.js';

/**
 * Lưu bí mật (refresh token) bằng safeStorage: Windows DPAPI / macOS Keychain / libsecret.
 * Nếu hệ điều hành không hỗ trợ mã hóa, bí mật chỉ giữ trong bộ nhớ (phải đăng nhập lại khi mở app).
 */
export class SecureStore {
  private memory = new Map<string, string>();
  constructor(private db: LocalDb) {}

  get available() {
    return safeStorage.isEncryptionAvailable();
  }
  set(key: string, value: string) {
    this.memory.set(key, value);
    if (this.available) this.db.set(`secure.${key}`, safeStorage.encryptString(value).toString('base64'));
  }
  get(key: string): string | null {
    const m = this.memory.get(key);
    if (m) return m;
    const enc = this.db.get<string>(`secure.${key}`);
    if (!enc || !this.available) return null;
    try {
      const v = safeStorage.decryptString(Buffer.from(enc, 'base64'));
      this.memory.set(key, v);
      return v;
    } catch {
      return null;
    }
  }
  delete(key: string) {
    this.memory.delete(key);
    this.db.delete(`secure.${key}`);
  }
}
