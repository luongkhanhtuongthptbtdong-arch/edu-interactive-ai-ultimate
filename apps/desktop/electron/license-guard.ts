import { verifyLease, decodeLeasePayloadUnsafe } from '@edu/license';
import type { DeviceInfo, LeasePayload, SignedLease } from '@edu/shared';
import type { ApiClient } from './api-client.js';
import type { LocalDb } from './local-db.js';

export type LicenseState =
  | { status: 'valid'; payload: LeasePayload; offlineRemainingMs: number; lastCheckAt: string | null; online: boolean }
  | { status: 'none' | 'invalid' | 'expired' | 'revoked' | 'offline_expired'; message: string; payload?: LeasePayload | null };

const SERVER_REJECT = new Set(['license_revoked', 'license_suspended', 'license_expired', 'device_blocked', 'device_released', 'no_activation']);

/** Quản lý lease bản quyền trên máy: kiểm tra offline bằng chữ ký Ed25519, check-in định kỳ khi online. */
export class LicenseGuard {
  private lastOnline = false;
  constructor(private db: LocalDb, private api: ApiClient, private device: DeviceInfo, private publicKeys: string[]) {}

  private touchClock() {
    const prev = this.db.get<string>('license.lastSeenAt');
    const now = new Date();
    if (!prev || Date.parse(prev) < now.getTime()) this.db.set('license.lastSeenAt', now.toISOString());
  }

  localState(): LicenseState {
    const lease = this.db.get<SignedLease>('license.lease');
    if (!lease) return { status: 'none', message: 'Thiết bị chưa kích hoạt bản quyền.' };
    const last = this.db.get<string>('license.lastSeenAt');
    const r = verifyLease(lease, {
      trustedPublicKeys: this.publicKeys,
      deviceFingerprint: this.device.fingerprint,
      lastSeenAt: last ? new Date(last) : null,
    });
    if (r.ok) {
      this.touchClock();
      return { status: 'valid', payload: r.payload, offlineRemainingMs: r.offlineRemainingMs, lastCheckAt: this.db.get<string>('license.lastCheckAt'), online: this.lastOnline };
    }
    const payload = r.payload ?? decodeLeasePayloadUnsafe(lease);
    if (r.reason === 'license_expired') return { status: 'expired', message: r.message, payload };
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

  /** Check-in với máy chủ. Máy chủ từ chối (thu hồi/khóa/hết hạn) => xóa lease cục bộ ngay. */
  async checkIn(): Promise<LicenseState> {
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
    this.db.delete('license.lease');
  }
}
