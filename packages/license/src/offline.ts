import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import type { LeasePayload, SignedLease } from '@edu/shared';
import { generateSigningKeyPair, keyIdForPublicKey } from './keys.js';
import { LeaseSigner } from './lease.js';

/**
 * Mã kích hoạt NGOẠI TUYẾN (chế độ lớp học trên máy này, không có máy chủ trung tâm).
 *
 * - Giáo viên gửi "Mã máy" (20 ký tự hex, rút từ dấu vân tay thiết bị) cho chủ sở hữu.
 * - Chủ sở hữu dùng KHÓA RIÊNG của mình (chỉ nằm trên máy chủ sở hữu, có mật khẩu) ký một lease gắn với mã máy đó,
 *   thời hạn dùng = thời hạn bản quyền. Kết quả là chuỗi "EDU1.<payload>.<chữ ký>.<mã khóa>".
 * - Ứng dụng kiểm tra chữ ký bằng khóa CÔNG KHAI nhúng sẵn — không cần mạng. Không thể tự tạo mã nếu không có khóa riêng.
 * - Hạn chế (ghi rõ trong tài liệu): không thu hồi được mã đã cấp trước khi hết hạn, vì không có máy chủ để kiểm tra.
 */
export const OFFLINE_CODE_PREFIX = 'EDU1.';
const OFFLINE_LICENSE_PREFIX = 'offline:';
const MACHINE_PREFIX = 'm:';

/** Mã máy hiển thị cho giáo viên: 20 ký tự hex đầu của dấu vân tay (80 bit), dạng XXXXX-XXXXX-XXXXX-XXXXX. */
export function machineCode(deviceFingerprint: string): string {
  const raw = deviceFingerprint.replace(/[^0-9a-f]/gi, '').slice(0, 20).toUpperCase();
  return raw.match(/.{1,5}/g)!.join('-');
}

/** Chuẩn hóa mã máy người dùng gõ/dán (bỏ dấu cách, gạch nối; chữ thường => hoa). null nếu sai định dạng. */
export function normalizeMachineCode(input: string): string | null {
  const raw = input.replace(/[\s-]/g, '').toUpperCase();
  return /^[0-9A-F]{20}$/.test(raw) ? raw.match(/.{5}/g)!.join('-') : null;
}

/** Giá trị deviceFingerprint trong lease ngoại tuyến tương ứng một thiết bị. */
export function offlineDeviceId(deviceFingerprint: string): string {
  return MACHINE_PREFIX + machineCode(deviceFingerprint).replace(/-/g, '');
}

export function isOfflineLease(payload: Pick<LeasePayload, 'licenseId'> | null | undefined): boolean {
  return !!payload && payload.licenseId.startsWith(OFFLINE_LICENSE_PREFIX);
}

export interface OfflineCodeInput {
  machineCode: string;
  plan: LeasePayload['plan'];
  expiresAt: Date;
  now?: Date;
}

/** Ký mã kích hoạt ngoại tuyến cho một máy. */
export function issueOfflineCode(signer: LeaseSigner, input: OfflineCodeInput): { code: string; payload: LeasePayload } {
  const mc = normalizeMachineCode(input.machineCode);
  if (!mc) throw new Error('Mã máy không hợp lệ (cần 20 ký tự 0-9, A-F, ví dụ 7F3A2-0C9B1-44E0D-A1B2C).');
  const now = input.now ?? new Date();
  if (!(input.expiresAt.getTime() > now.getTime())) throw new Error('Ngày hết hạn phải sau thời điểm hiện tại.');
  const expires = input.expiresAt.toISOString();
  const payload: LeasePayload = {
    v: 1,
    leaseId: randomUUID(),
    licenseId: OFFLINE_LICENSE_PREFIX + randomUUID(),
    userId: 'offline',
    plan: input.plan,
    deviceFingerprint: MACHINE_PREFIX + mc.replace(/-/g, ''),
    maxDevices: 1,
    licenseExpiresAt: expires,
    // Không có máy chủ để gia hạn lease: lease dùng được tới hết hạn bản quyền.
    leaseExpiresAt: expires,
    issuedAt: now.toISOString(),
  };
  const lease = signer.sign(payload);
  return { code: `${OFFLINE_CODE_PREFIX}${lease.payload}.${lease.signature}.${lease.keyId}`, payload };
}

/** Đọc mã kích hoạt đã dán (cho phép xuống dòng/khoảng trắng do ứng dụng nhắn tin chèn vào). */
export function parseOfflineCode(text: string): SignedLease | null {
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(OFFLINE_CODE_PREFIX)) return null;
  const parts = t.slice(OFFLINE_CODE_PREFIX.length).split('.');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null;
  return { payload: parts[0]!, signature: parts[1]!, keyId: parts[2]! };
}

// ---------------- Khóa của chủ sở hữu (lưu trong tệp, mã hóa bằng mật khẩu) ----------------

export interface OwnerKeyFile {
  format: 'edu-owner-key';
  v: 1;
  keyId: string;
  publicKeyPem: string;
  kdf: { name: 'scrypt'; N: number; r: number; p: number; salt: string };
  cipher: { name: 'aes-256-gcm'; iv: string; tag: string; data: string };
  createdAt: string;
}

const SCRYPT = { N: 1 << 17, r: 8, p: 1 };
const scryptKey = (pass: string, salt: Buffer, k: { N: number; r: number; p: number }) =>
  scryptSync(pass.normalize('NFC'), salt, 32, { N: k.N, r: k.r, p: k.p, maxmem: 256 * 1024 * 1024 });

export const OWNER_PASSPHRASE_MIN = 10;

/** Sinh cặp khóa chủ sở hữu. Khóa riêng chỉ tồn tại dưới dạng đã mã hóa bằng mật khẩu (scrypt + AES-256-GCM). */
export function createOwnerKeyFile(passphrase: string, now = new Date()): OwnerKeyFile {
  if (passphrase.length < OWNER_PASSPHRASE_MIN) throw new Error(`Mật khẩu khóa chủ sở hữu cần tối thiểu ${OWNER_PASSPHRASE_MIN} ký tự.`);
  const kp = generateSigningKeyPair();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', scryptKey(passphrase, salt, SCRYPT), iv);
  const data = Buffer.concat([c.update(kp.privateKeyPem, 'utf8'), c.final()]);
  return {
    format: 'edu-owner-key',
    v: 1,
    keyId: kp.keyId,
    publicKeyPem: kp.publicKeyPem,
    kdf: { name: 'scrypt', ...SCRYPT, salt: salt.toString('base64') },
    cipher: { name: 'aes-256-gcm', iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') },
    createdAt: now.toISOString(),
  };
}

export function parseOwnerKeyFile(text: string): OwnerKeyFile {
  let o: OwnerKeyFile;
  try {
    o = JSON.parse(text) as OwnerKeyFile;
  } catch {
    throw new Error('Tệp không phải khóa chủ sở hữu EDU.');
  }
  if (o?.format !== 'edu-owner-key' || o.v !== 1 || o.kdf?.name !== 'scrypt' || o.cipher?.name !== 'aes-256-gcm' || typeof o.publicKeyPem !== 'string')
    throw new Error('Tệp không phải khóa chủ sở hữu EDU (hoặc phiên bản không hỗ trợ).');
  if (o.kdf.N > 1 << 20 || o.kdf.r > 16 || o.kdf.p > 4) throw new Error('Tham số khóa không hợp lệ.');
  return o;
}

/** Mở khóa bằng mật khẩu => bộ ký. Sai mật khẩu hoặc tệp bị sửa => lỗi. */
export function unlockOwnerKey(file: OwnerKeyFile, passphrase: string): LeaseSigner {
  let pem: string;
  try {
    const d = createDecipheriv('aes-256-gcm', scryptKey(passphrase, Buffer.from(file.kdf.salt, 'base64'), file.kdf), Buffer.from(file.cipher.iv, 'base64'));
    d.setAuthTag(Buffer.from(file.cipher.tag, 'base64'));
    pem = Buffer.concat([d.update(Buffer.from(file.cipher.data, 'base64')), d.final()]).toString('utf8');
  } catch {
    throw new Error('Sai mật khẩu khóa chủ sở hữu (hoặc tệp khóa đã bị thay đổi).');
  }
  const signer = new LeaseSigner(pem);
  if (signer.keyId !== keyIdForPublicKey(file.publicKeyPem)) throw new Error('Tệp khóa không nhất quán.');
  return signer;
}

/** Dấu vân tay ngắn của khóa công khai để chủ sở hữu đối chiếu bằng mắt. */
export function publicKeyFingerprint(publicKeyPem: string): string {
  return createHash('sha256').update(publicKeyPem.trim()).digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g)!.join(' ');
}
