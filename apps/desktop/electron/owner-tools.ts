import { randomUUID } from 'node:crypto';
import {
  createOwnerKeyFile, issueOfflineCode, keyIdForPublicKey, normalizeMachineCode, parseOwnerKeyFile, publicKeyFingerprint, unlockOwnerKey,
  type LeaseSigner, type OwnerKeyFile,
} from '@edu/license';
import { z } from 'zod';
import type { LocalDb } from './local-db.js';

export interface IssuedCode {
  id: string;
  issuedAt: string;
  machineCode: string;
  teacher: string;
  plan: 'trial' | 'standard' | 'pro';
  expiresAt: string;
  keyId: string;
}

export interface OwnerStatus {
  unlocked: boolean;
  keyId: string | null;
  fingerprint: string | null;
  publicKeyPem: string | null;
  /** Khóa công khai đã được nhúng trong bản cài đặt đang chạy (mã ký ra dùng được ngay với bản này). */
  trustedByThisBuild: boolean;
}

const issueSchema = z.object({
  machineCode: z.string().min(5).max(64),
  teacher: z.string().trim().min(1, 'Nhập tên giáo viên (để chủ sở hữu tự đối chiếu).').max(120),
  plan: z.enum(['trial', 'standard', 'pro']),
  days: z.number().int().min(1).max(3650),
});

/**
 * Công cụ của CHỦ SỞ HỮU phần mềm để cấp mã kích hoạt ngoại tuyến.
 * Khóa riêng chỉ được giải mã vào bộ nhớ của tiến trình chính khi chủ sở hữu nhập đúng mật khẩu; không bao giờ ghi ra
 * dạng rõ, không gửi sang giao diện. Mỗi lần cấp mã được ghi nhật ký trên máy (không lưu toàn văn mã).
 */
export class OwnerTools {
  private signer: LeaseSigner | null = null;
  private file: OwnerKeyFile | null = null;

  constructor(private db: LocalDb, private trustedPublicKeys: string[]) {}

  private trusted(pem: string) {
    const id = keyIdForPublicKey(pem);
    return this.trustedPublicKeys.some((k) => keyIdForPublicKey(k) === id);
  }

  status(): OwnerStatus {
    const f = this.file;
    return {
      unlocked: !!this.signer,
      keyId: f?.keyId ?? null,
      fingerprint: f ? publicKeyFingerprint(f.publicKeyPem) : null,
      publicKeyPem: f?.publicKeyPem ?? null,
      trustedByThisBuild: f ? this.trusted(f.publicKeyPem) : false,
    };
  }

  /** Tạo khóa mới; trả về nội dung tệp khóa (đã mã hóa) để lưu ra nơi chủ sở hữu chọn. Khóa được mở sẵn để dùng. */
  create(passphrase: string): string {
    const file = createOwnerKeyFile(passphrase);
    this.file = file;
    this.signer = unlockOwnerKey(file, passphrase);
    this.audit('owner.key_create', { keyId: file.keyId });
    return JSON.stringify(file, null, 2) + '\n';
  }

  open(fileText: string, passphrase: string): OwnerStatus {
    const file = parseOwnerKeyFile(fileText);
    this.signer = unlockOwnerKey(file, passphrase);
    this.file = file;
    this.audit('owner.key_unlock', { keyId: file.keyId });
    return this.status();
  }

  lock() {
    this.signer = null;
    this.file = null;
  }

  issue(input: unknown): { code: string; record: IssuedCode; trustedByThisBuild: boolean } {
    if (!this.signer || !this.file) throw new Error('Chưa mở khóa chủ sở hữu.');
    const i = issueSchema.parse(input);
    const mc = normalizeMachineCode(i.machineCode);
    if (!mc) throw new Error('Mã máy không hợp lệ (cần 20 ký tự 0-9, A-F, ví dụ 7F3A2-0C9B1-44E0D-A1B2C).');
    const expiresAt = new Date(Date.now() + i.days * 86_400_000);
    const { code } = issueOfflineCode(this.signer, { machineCode: mc, plan: i.plan, expiresAt });
    const record: IssuedCode = { id: randomUUID(), issuedAt: new Date().toISOString(), machineCode: mc, teacher: i.teacher, plan: i.plan, expiresAt: expiresAt.toISOString(), keyId: this.file.keyId };
    const list = this.db.get<IssuedCode[]>('owner.issued') ?? [];
    this.db.set('owner.issued', [record, ...list].slice(0, 5000));
    this.audit('owner.code_issue', { machineCode: mc, teacher: i.teacher, plan: i.plan, expiresAt: record.expiresAt });
    return { code, record, trustedByThisBuild: this.trusted(this.file.publicKeyPem) };
  }

  issued(): IssuedCode[] {
    return this.db.get<IssuedCode[]>('owner.issued') ?? [];
  }

  /** Nhật ký thao tác của chủ sở hữu trên máy (không chứa mật khẩu, khóa hay toàn văn mã). */
  private audit(action: string, detail: Record<string, unknown>) {
    const log = this.db.get<{ at: string; action: string; detail: Record<string, unknown> }[]>('owner.audit') ?? [];
    this.db.set('owner.audit', [{ at: new Date().toISOString(), action, detail }, ...log].slice(0, 5000));
  }
}
