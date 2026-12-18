import { verifyLease, decodeLeasePayloadUnsafe, isOfflineLease, offlineDeviceId, parseOfflineCode } from '@edu/license';
import type { DeviceInfo, LeasePayload, SignedLease } from '@edu/shared';
import type { ApiClient } from './api-client.js';
import type { LocalDb } from './local-db.js';

export type LicenseState =
  | { status: 'valid'; payload: LeasePayload; offlineRemainingMs: number; lastCheckAt: string | null; online: boolean }
  | { status: 'none' | 'invalid' | 'expired' | 'revoked' | 'offline_expired'; message: string; payload?: LeasePayload | null };

const SERVER_REJECT = new Set(['license_revoked', 'license_suspended', 'license_expired', 'device_blocked', 'device_released', 'no_activation']);

export type AppMode = 'local' | 'server';

/**
 * Quản lý lease bản quyền trên máy: kiểm tra offline bằng chữ ký Ed25519, check-in định kỳ khi online.
 * Chế độ "lớp học trên máy này" dùng mã kích hoạt ngoại tuyến (lưu riêng ở license.offlineLease), chỉ kiểm tra chữ ký.
 */
export class LicenseGuard {
  private lastOnline = false;
  constructor(
    private db: LocalDb,
    private api: ApiClient,
    private device: DeviceInfo,
    private publicKeys: string[],
    private mode: () => AppMode | null = () => 'server',
  ) {}

  private get leaseKey() {
    return this.mode() === 'local' ? 'license.offlineLease' : 'license.lease';
  }

  private touchClock() {
    const prev = this.db.get<string>('license.lastSeenAt');
    const now = new Date();
    if (!prev || Date.parse(prev) < now.getTime()) this.db.set('license.lastSeenAt', now.toISOString());
  }

  localState(): LicenseState {
    const local = this.mode() === 'local';
    const lease = this.db.get<SignedLease>(this.leaseKey);
    if (!lease) return { status: 'none', message: local ? 'Máy này chưa có mã kích hoạt.' : 'Thiết bị chưa kích hoạt bản quyền.' };
    const last = this.db.get<string>('license.lastSeenAt');
    const decoded = decodeLeasePayloadUnsafe(lease);
    // Lease ngoại tuyến gắn với "mã máy"; lease của máy chủ gắn với dấu vân tay đầy đủ. Mỗi chế độ chỉ nhận đúng loại của mình.
    if (decoded && isOfflineLease(decoded) !== local)
      return { status: 'invalid', message: 'Mã này không dùng cho chế độ hiện tại.', payload: decoded };
    const r = verifyLease(lease, {
      trustedPublicKeys: this.publicKeys,
      deviceFingerprint: local ? offlineDeviceId(this.device.fingerprint) : this.device.fingerprint,
      lastSeenAt: last ? new Date(last) : null,
    });
    if (r.ok) {
      this.touchClock();
      return { status: 'valid', payload: r.payload, offlineRemainingMs: r.offlineRemainingMs, lastCheckAt: this.db.get<string>('license.lastCheckAt'), online: this.lastOnline };
    }
    const payload = r.payload ?? decodeLeasePayloadUnsafe(lease);
    if (r.reason === 'license_expired') return { status: 'expired', message: r.message, payload };
    if (local && r.reason === 'clock_rollback')
      return { status: 'invalid', message: 'Phát hiện đồng hồ máy tính bị chỉnh lùi. Hãy chỉnh lại ngày giờ đúng của máy.', payload };
    if (r.reason === 'lease_expired' || r.reason === 'clock_rollback') return { status: 'offline_expired', message: r.message, payload };
    return { status: 'invalid', message: r.message, payload };
  }

  private store(lease: SignedLease) {
    this.db.set('license.lease', lease);
    this.db.set('license.lastCheckAt', new Date().toISOString());
    this.lastOnline = true;
    this.touchClock();
  }

  async activate(licenseKey: string) {
    const r = await this.api.request<{ lease: SignedLease }>('POST', '/api/licenses/activate', { licenseKey, device: this.device });
    if (r.ok && r.data) this.store(r.data.lease);
    return { ...r, data: r.ok ? this.localState() : undefined };
  }

  /** Nhập mã kích hoạt ngoại tuyến (chế độ trên máy này). Chỉ lưu nếu chữ ký và mã máy hợp lệ. */
  activateOffline(code: string): { ok: true; state: LicenseState } | { ok: false; message: string } {
    const lease = parseOfflineCode(code);
    if (!lease) return { ok: false, message: 'Mã kích hoạt không đúng định dạng (mã bắt đầu bằng "EDU1."). Hãy dán lại toàn bộ mã.' };
    const payload = decodeLeasePayloadUnsafe(lease);
    if (!payload || !isOfflineLease(payload)) return { ok: false, message: 'Mã kích hoạt bị hỏng hoặc không phải mã cho chế độ trên máy này.' };
    const r = verifyLease(lease, {
      trustedPublicKeys: this.publicKeys,
      deviceFingerprint: offlineDeviceId(this.device.fingerprint),
      lastSeenAt: null,
    });
    if (!r.ok) {
      const msg: Record<string, string> = {
        device_mismatch: 'Mã này được cấp cho máy khác. Hãy gửi đúng "Mã máy" hiển thị trên máy này cho người cấp mã.',
        unknown_key: 'Mã không do chủ sở hữu của bản cài đặt này ký (khóa không được tin cậy).',
        bad_signature: 'Mã kích hoạt không hợp lệ (chữ ký sai — có thể bị sửa hoặc dán thiếu).',
        license_expired: 'Mã kích hoạt đã hết hạn.',
      };
      return { ok: false, message: msg[r.reason] ?? r.message };
    }
    this.db.set('license.offlineLease', lease);
    this.touchClock();
    return { ok: true, state: this.localState() };
  }

  /** Check-in với máy chủ. Máy chủ từ chối (thu hồi/khóa/hết hạn) => xóa lease cục bộ ngay. */
  async checkIn(): Promise<LicenseState> {
    if (this.mode() === 'local') {
      // Không có máy chủ trung tâm: chỉ kiểm tra chữ ký và hạn dùng trên máy.
      this.lastOnline = false;
      return this.localState();
    }
    if (!this.api.hasRefreshToken) {
      this.lastOnline = false;
      return this.localState();
    }
    const r = await this.api.request<{ lease: SignedLease }>('POST', '/api/licenses/lease', { device: this.device });
    if (r.ok && r.data) {
      this.store(r.data.lease);
    } else if (r.error && SERVER_REJECT.has(r.error.code)) {
      this.lastOnline = true;
      const payload = this.localState();
      this.db.delete('license.lease');
      return {
        status: r.error.code === 'license_expired' ? 'expired' : r.error.code === 'no_activation' ? 'none' : 'revoked',
        message: r.error.message,
        payload: 'payload' in payload ? payload.payload : null,
      };
    } else {
      this.lastOnline = r.status !== 0 && r.status < 500 ? true : false;
    }
    return this.localState();
  }

  clear() {
    this.db.delete(this.leaseKey);
  }
}
