import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import type { LeasePayload, SignedLease } from '@edu/shared';
import { keyIdForPublicKey } from './keys.js';

const b64url = (buf: Buffer) => buf.toString('base64url');

export class LeaseSigner {
  private readonly key: KeyObject;
  readonly keyId: string;
  constructor(privateKeyPem: string) {
    this.key = createPrivateKey(privateKeyPem);
    if (this.key.asymmetricKeyType !== 'ed25519') throw new Error('Khóa ký bản quyền phải là Ed25519');
    const pub = createPublicKey(this.key).export({ type: 'spki', format: 'pem' }).toString();
    this.keyId = keyIdForPublicKey(pub);
  }
  publicKeyPem(): string {
    return createPublicKey(this.key).export({ type: 'spki', format: 'pem' }).toString();
  }
  sign(payload: LeasePayload): SignedLease {
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const signature = sign(null, body, this.key);
    return { payload: b64url(body), signature: b64url(signature), keyId: this.keyId };
  }
}

export type LeaseCheckResult =
  | { ok: true; payload: LeasePayload; offlineRemainingMs: number }
  | {
      ok: false;
      reason:
        | 'malformed'
        | 'bad_signature'
        | 'unknown_key'
        | 'device_mismatch'
        | 'lease_expired'
        | 'license_expired'
        | 'clock_rollback';
      message: string;
      payload?: LeasePayload;
    };

export interface VerifyOptions {
  /** Danh sách khóa công khai tin cậy (PEM) — được nhúng trong ứng dụng desktop. */
  trustedPublicKeys: string[];
  deviceFingerprint: string;
  now?: Date;
  /** Mốc thời gian lớn nhất ứng dụng từng ghi nhận, để phát hiện quay ngược đồng hồ. */
  lastSeenAt?: Date | null;
  /** Dung sai quay ngược đồng hồ (ms). Mặc định 10 phút. */
  rollbackToleranceMs?: number;
}

const MESSAGES: Record<string, string> = {
  malformed: 'Dữ liệu bản quyền bị hỏng.',
  bad_signature: 'Chữ ký bản quyền không hợp lệ.',
  unknown_key: 'Bản quyền được ký bởi khóa không được tin cậy.',
  device_mismatch: 'Bản quyền không thuộc thiết bị này.',
  lease_expired: 'Đã hết thời gian dùng ngoại tuyến. Hãy kết nối Internet để xác thực lại.',
  license_expired: 'Bản quyền đã hết hạn.',
  clock_rollback: 'Phát hiện đồng hồ hệ thống bị chỉnh lùi. Hãy kết nối Internet để xác thực lại.',
};

function isLeasePayload(v: unknown): v is LeasePayload {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    o.v === 1 &&
    typeof o.leaseId === 'string' &&
    typeof o.licenseId === 'string' &&
    typeof o.userId === 'string' &&
    typeof o.deviceFingerprint === 'string' &&
    typeof o.licenseExpiresAt === 'string' &&
    typeof o.leaseExpiresAt === 'string' &&
    typeof o.issuedAt === 'string' &&
    typeof o.maxDevices === 'number' &&
    (o.plan === 'trial' || o.plan === 'standard' || o.plan === 'pro')
  );
}

/** Kiểm tra lease hoàn toàn cục bộ (dùng khi offline). */
export function verifyLease(lease: SignedLease, opts: VerifyOptions): LeaseCheckResult {
  const fail = (reason: Exclude<LeaseCheckResult, { ok: true }>['reason'], payload?: LeasePayload): LeaseCheckResult => ({
    ok: false,
    reason,
    message: MESSAGES[reason] ?? reason,
    payload,
  });
  if (!lease || typeof lease.payload !== 'string' || typeof lease.signature !== 'string') return fail('malformed');
  const key = opts.trustedPublicKeys.find((k) => keyIdForPublicKey(k) === lease.keyId);
  if (!key) return fail('unknown_key');
  let body: Buffer;
  let signature: Buffer;
  try {
    body = Buffer.from(lease.payload, 'base64url');
    signature = Buffer.from(lease.signature, 'base64url');
  } catch {
    return fail('malformed');
  }
  let valid: boolean;
  try {
    valid = verify(null, body, createPublicKey(key), signature);
  } catch {
    valid = false;
  }
  if (!valid) return fail('bad_signature');
  let payload: unknown;
  try {
    payload = JSON.parse(body.toString('utf8'));
  } catch {
    return fail('malformed');
  }
  if (!isLeasePayload(payload)) return fail('malformed');
  if (payload.deviceFingerprint !== opts.deviceFingerprint) return fail('device_mismatch', payload);

  const now = opts.now ?? new Date();
  const tolerance = opts.rollbackToleranceMs ?? 10 * 60 * 1000;
  const issuedAt = Date.parse(payload.issuedAt);
  if (now.getTime() + tolerance < issuedAt) return fail('clock_rollback', payload);
  if (opts.lastSeenAt && now.getTime() + tolerance < opts.lastSeenAt.getTime()) return fail('clock_rollback', payload);
  if (now.getTime() >= Date.parse(payload.licenseExpiresAt)) return fail('license_expired', payload);
  const leaseExp = Date.parse(payload.leaseExpiresAt);
  if (now.getTime() >= leaseExp) return fail('lease_expired', payload);
  return { ok: true, payload, offlineRemainingMs: leaseExp - now.getTime() };
}

/** Giải mã payload không kiểm tra chữ ký — chỉ dùng để hiển thị. */
export function decodeLeasePayloadUnsafe(lease: SignedLease): LeasePayload | null {
  try {
    const v = JSON.parse(Buffer.from(lease.payload, 'base64url').toString('utf8'));
    return isLeasePayload(v) ? v : null;
  } catch {
    return null;
  }
}
