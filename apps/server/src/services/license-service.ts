import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '@edu/database';
import { hashLicenseKey, type LeaseSigner } from '@edu/license';
import type { DeviceInfo, LeasePayload, SignedLease } from '@edu/shared';
import { HttpError, forbidden, notFound } from '../lib/errors.js';
import { usage } from '../lib/audit.js';

export interface LicenseRow {
  id: string;
  key_hint: string;
  plan: 'trial' | 'standard' | 'pro';
  duration_days: number;
  max_devices: number;
  status: 'active' | 'suspended' | 'revoked';
  status_reason: string | null;
  note: string | null;
  owner_user_id: string | null;
  activate_before: Date | null;
  activated_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
}

interface DeviceRow {
  id: string;
  license_id: string;
  fingerprint: string;
  status: 'active' | 'released' | 'blocked';
}

export const licenseToJson = (l: LicenseRow) => ({
  id: l.id,
  keyHint: l.key_hint,
  plan: l.plan,
  durationDays: l.duration_days,
  maxDevices: l.max_devices,
  status: l.status,
  statusReason: l.status_reason,
  note: l.note,
  ownerUserId: l.owner_user_id,
  activateBefore: l.activate_before?.toISOString() ?? null,
  activatedAt: l.activated_at?.toISOString() ?? null,
  expiresAt: l.expires_at?.toISOString() ?? null,
  createdAt: l.created_at.toISOString(),
  isExpired: !!l.expires_at && l.expires_at.getTime() <= Date.now(),
});

const err = (status: number, code: string, msg: string) => new HttpError(status, code, msg);

function assertUsable(l: LicenseRow) {
  if (l.status === 'revoked') throw forbidden('Mã bản quyền đã bị thu hồi.', 'license_revoked');
  if (l.status === 'suspended') throw forbidden('Mã bản quyền đang bị tạm khóa.', 'license_suspended');
  if (l.expires_at && l.expires_at.getTime() <= Date.now()) throw forbidden('Mã bản quyền đã hết hạn.', 'license_expired');
}

export class LicenseService {
  constructor(private db: Db, private signer: LeaseSigner, private offlineGraceDays: number) {}

  private async issueLease(c: DbClient, l: LicenseRow, device: DeviceRow, userId: string): Promise<SignedLease> {
    const now = new Date();
    const grace = new Date(now.getTime() + this.offlineGraceDays * 86_400_000);
    const leaseExp = l.expires_at && l.expires_at < grace ? l.expires_at : grace;
    const leaseId = randomUUID();
    await c.query('INSERT INTO license_leases (id, license_id, device_id, issued_at, expires_at) VALUES ($1,$2,$3,$4,$5)', [
      leaseId, l.id, device.id, now, leaseExp,
    ]);
    const payload: LeasePayload = {
      v: 1,
      leaseId,
      licenseId: l.id,
      userId,
      plan: l.plan,
      deviceFingerprint: device.fingerprint,
      maxDevices: l.max_devices,
      licenseExpiresAt: l.expires_at!.toISOString(),
      leaseExpiresAt: leaseExp.toISOString(),
      issuedAt: now.toISOString(),
    };
    return this.signer.sign(payload);
  }

  /** Kích hoạt mã bản quyền cho tài khoản + thiết bị. Trial bắt đầu tính từ lần kích hoạt hợp lệ đầu tiên. */
  async activate(userId: string, licenseKey: string, device: DeviceInfo) {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const found = await c.query<LicenseRow>('SELECT * FROM licenses WHERE key_hash = $1 FOR UPDATE', [hashLicenseKey(licenseKey)]);
      const l = found.rows[0];
      if (!l) throw err(404, 'license_not_found', 'Mã bản quyền không tồn tại.');
      assertUsable(l);
      if (l.owner_user_id && l.owner_user_id !== userId) throw forbidden('Mã bản quyền đã được kích hoạt bởi tài khoản khác.', 'license_owned_by_other');
      if (!l.activated_at && l.activate_before && l.activate_before.getTime() < Date.now())
        throw forbidden('Mã bản quyền đã quá hạn kích hoạt.', 'activation_window_closed');

      if (l.plan === 'trial') {
        const t = await c.query<{ license_id: string }>('SELECT license_id FROM trial_devices WHERE fingerprint = $1', [device.fingerprint]);
        if (t.rows[0] && t.rows[0].license_id !== l.id) throw forbidden('Thiết bị này đã sử dụng bản dùng thử trước đây.', 'trial_already_used');
        if (!t.rows[0]) await c.query('INSERT INTO trial_devices (fingerprint, license_id) VALUES ($1,$2)', [device.fingerprint, l.id]);
      }

      if (!l.activated_at) {
        const upd = await c.query<LicenseRow>(
          `UPDATE licenses SET owner_user_id = $2, activated_at = now(), expires_at = now() + make_interval(days => duration_days), updated_at = now()
           WHERE id = $1 RETURNING *`,
          [l.id, userId],
        );
        Object.assign(l, upd.rows[0]);
      } else if (!l.owner_user_id) {
        await c.query('UPDATE licenses SET owner_user_id = $2, updated_at = now() WHERE id = $1', [l.id, userId]);
        l.owner_user_id = userId;
      }

      const existing = await c.query<DeviceRow>('SELECT * FROM license_devices WHERE license_id = $1 AND fingerprint = $2 FOR UPDATE', [
        l.id, device.fingerprint,
      ]);
      let dev = existing.rows[0];
      if (dev?.status === 'blocked') throw forbidden('Thiết bị này đã bị chủ sở hữu chặn.', 'device_blocked');
      if (!dev || dev.status === 'released') {
        const cnt = await c.query<{ n: string }>("SELECT count(*) AS n FROM license_devices WHERE license_id = $1 AND status = 'active'", [l.id]);
        if (Number(cnt.rows[0]!.n) >= l.max_devices)
          throw forbidden(`Mã bản quyền đã đạt giới hạn ${l.max_devices} thiết bị. Liên hệ chủ sở hữu để chuyển thiết bị.`, 'device_limit_reached');
      }
      if (!dev) {
        const ins = await c.query<DeviceRow>(
          'INSERT INTO license_devices (license_id, fingerprint, name, platform, app_version) VALUES ($1,$2,$3,$4,$5) RETURNING *',
          [l.id, device.fingerprint, device.name, device.platform, device.appVersion],
        );
        dev = ins.rows[0]!;
      } else {
        const upd = await c.query<DeviceRow>(
          `UPDATE license_devices SET status = 'active', released_at = NULL, name = $2, platform = $3, app_version = $4, last_seen_at = now()
           WHERE id = $1 RETURNING *`,
          [dev.id, device.name, device.platform, device.appVersion],
        );
        dev = upd.rows[0]!;
      }
      const lease = await this.issueLease(c, l, dev, userId);
      await usage(c, { userId, licenseId: l.id, deviceId: dev.id, kind: 'license.activate', detail: { appVersion: device.appVersion } });
      await c.query('COMMIT');
      return { license: licenseToJson(l), lease };
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  /** Gia hạn lease (check-in định kỳ khi có Internet). */
  async refreshLease(userId: string, device: DeviceInfo) {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const found = await c.query<LicenseRow & { device_id: string; device_status: DeviceRow['status'] }>(
        `SELECT l.*, d.id AS device_id, d.status AS device_status FROM license_devices d JOIN licenses l ON l.id = d.license_id
         WHERE d.fingerprint = $1 AND l.owner_user_id = $2
         ORDER BY (d.status = 'active') DESC, (l.status = 'active') DESC, l.expires_at DESC NULLS LAST LIMIT 1 FOR UPDATE OF l`,
        [device.fingerprint, userId],
      );
      const row = found.rows[0];
      if (!row) throw err(404, 'no_activation', 'Thiết bị này chưa được kích hoạt bản quyền.');
      if (row.device_status === 'blocked') throw forbidden('Thiết bị này đã bị chủ sở hữu chặn.', 'device_blocked');
      if (row.device_status === 'released') throw forbidden('Thiết bị đã được gỡ khỏi mã bản quyền. Hãy kích hoạt lại.', 'device_released');
      assertUsable(row);
      await c.query('UPDATE license_devices SET last_seen_at = now(), app_version = $2, name = $3 WHERE id = $1', [
        row.device_id, device.appVersion, device.name,
      ]);
      const lease = await this.issueLease(c, row, { id: row.device_id, license_id: row.id, fingerprint: device.fingerprint, status: 'active' }, userId);
      await usage(c, { userId, licenseId: row.id, deviceId: row.device_id, kind: 'license.checkin', detail: { appVersion: device.appVersion } });
      await c.query('COMMIT');
      return { license: licenseToJson(row), lease };
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  async listForUser(userId: string) {
    const r = await this.db.query<LicenseRow>('SELECT * FROM licenses WHERE owner_user_id = $1 ORDER BY activated_at DESC NULLS LAST', [userId]);
    return r.rows.map(licenseToJson);
  }

  async get(id: string) {
    const r = await this.db.query<LicenseRow>('SELECT * FROM licenses WHERE id = $1', [id]);
    if (!r.rows[0]) throw notFound('Không tìm thấy mã bản quyền.');
    return r.rows[0];
  }
}
