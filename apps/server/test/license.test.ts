import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyLease } from '@edu/license';
import { device, setup } from './helpers.js';

let t: Awaited<ReturnType<typeof setup>>;
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => t.db.end());

async function createLicense(body: Record<string, unknown>) {
  const r = await t.api.post('/api/admin/licenses').set(auth(t.admin.accessToken)).send(body);
  expect(r.status).toBe(201);
  return r.body.created as { key: string; license: { id: string } }[];
}

describe('license lifecycle', () => {
  it('trial 7 ngày bắt đầu từ lần kích hoạt đầu tiên', async () => {
    const [c] = await createLicense({ plan: 'trial', durationDays: 30, maxDevices: 5 });
    // Trial luôn bị ép 7 ngày, 1 thiết bị
    const detail0 = await t.api.get(`/api/admin/licenses/${c!.license.id}`).set(auth(t.admin.accessToken));
    expect(detail0.body.license).toMatchObject({ durationDays: 7, maxDevices: 1, activatedAt: null, expiresAt: null });
    // Máy chủ không lưu mã gốc
    const raw = await t.db.query('SELECT * FROM licenses WHERE id = $1', [c!.license.id]);
    expect(JSON.stringify(raw.rows[0])).not.toContain(c!.key);

    const teacher = await t.newTeacher();
    const before = Date.now();
    const a = await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: c!.key.toLowerCase(), device: device('a') });
    expect(a.status).toBe(200);
    const exp = Date.parse(a.body.license.expiresAt);
    const act = Date.parse(a.body.license.activatedAt);
    expect(act).toBeGreaterThanOrEqual(before - 2000);
    expect(exp - act).toBe(7 * 86400000);
    const v = verifyLease(a.body.lease, { trustedPublicKeys: [t.kp.publicKeyPem], deviceFingerprint: device('a').fingerprint });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.payload.plan).toBe('trial');
  });

  it('mỗi thiết bị chỉ dùng thử một lần', async () => {
    const [c1, c2] = await createLicense({ plan: 'trial', durationDays: 7, maxDevices: 1, quantity: 2 });
    const t1 = await t.newTeacher();
    const t2 = await t.newTeacher();
    expect((await t.api.post('/api/licenses/activate').set(auth(t1.accessToken)).send({ licenseKey: c1!.key, device: device('b') })).status).toBe(200);
    const r = await t.api.post('/api/licenses/activate').set(auth(t2.accessToken)).send({ licenseKey: c2!.key, device: device('b') });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('trial_already_used');
  });

  it('giới hạn thiết bị, chuyển thiết bị bởi chủ sở hữu, mã gắn với một tài khoản', async () => {
    const [c] = await createLicense({ plan: 'standard', durationDays: 365, maxDevices: 2 });
    const teacher = await t.newTeacher();
    const act = (seed: string) => t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: c!.key, device: device(seed) });
    expect((await act('c')).status).toBe(200);
    expect((await act('d')).status).toBe(200);
    expect((await act('c')).status).toBe(200); // kích hoạt lại cùng máy không tốn chỗ
    const third = await act('e');
    expect(third.status).toBe(403);
    expect(third.body.error.code).toBe('device_limit_reached');

    const other = await t.newTeacher();
    const steal = await t.api.post('/api/licenses/activate').set(auth(other.accessToken)).send({ licenseKey: c!.key, device: device('f') });
    expect(steal.body.error.code).toBe('license_owned_by_other');

    const detail = await t.api.get(`/api/admin/licenses/${c!.license.id}`).set(auth(t.admin.accessToken));
    expect(detail.body.devices).toHaveLength(2);
    const dev = detail.body.devices.find((d: { fingerprint: string }) => d.fingerprint === device('c').fingerprint);
    const rel = await t.api.post(`/api/admin/licenses/${c!.license.id}/devices/${dev.id}/release`).set(auth(t.admin.accessToken));
    expect(rel.status).toBe(200);
    expect((await act('e')).status).toBe(200);
    // Máy đã gỡ không gia hạn lease được nữa
    const lease = await t.api.post('/api/licenses/lease').set(auth(teacher.accessToken)).send({ device: device('c') });
    expect(lease.body.error.code).toBe('device_released');
  });

  it('thu hồi, tạm khóa, gia hạn', async () => {
    const [c] = await createLicense({ plan: 'pro', durationDays: 30, maxDevices: 1 });
    const teacher = await t.newTeacher();
    const a = await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: c!.key, device: device('g') });
    const exp0 = Date.parse(a.body.license.expiresAt);

    const ext = await t.api.post(`/api/admin/licenses/${c!.license.id}/extend`).set(auth(t.admin.accessToken)).send({ days: 10 });
    expect(Date.parse(ext.body.license.expiresAt) - exp0).toBe(10 * 86400000);

    await t.api.post(`/api/admin/licenses/${c!.license.id}/status`).set(auth(t.admin.accessToken)).send({ status: 'suspended' });
    let lease = await t.api.post('/api/licenses/lease').set(auth(teacher.accessToken)).send({ device: device('g') });
    expect(lease.body.error.code).toBe('license_suspended');
    await t.api.post(`/api/admin/licenses/${c!.license.id}/status`).set(auth(t.admin.accessToken)).send({ status: 'active' });
    lease = await t.api.post('/api/licenses/lease').set(auth(teacher.accessToken)).send({ device: device('g') });
    expect(lease.status).toBe(200);
    const v = verifyLease(lease.body.lease, { trustedPublicKeys: [t.kp.publicKeyPem], deviceFingerprint: device('g').fingerprint });
    expect(v.ok).toBe(true);
    if (v.ok) {
      // Lease offline tối đa 7 ngày (mặc định)
      expect(Date.parse(v.payload.leaseExpiresAt) - Date.parse(v.payload.issuedAt)).toBe(7 * 86400000);
    }

    await t.api.post(`/api/admin/licenses/${c!.license.id}/status`).set(auth(t.admin.accessToken)).send({ status: 'revoked', reason: 'test' });
    lease = await t.api.post('/api/licenses/lease').set(auth(teacher.accessToken)).send({ device: device('g') });
    expect(lease.body.error.code).toBe('license_revoked');
    const reopen = await t.api.post(`/api/admin/licenses/${c!.license.id}/status`).set(auth(t.admin.accessToken)).send({ status: 'active' });
    expect(reopen.status).toBe(409);

    const logs = await t.api.get('/api/admin/audit-logs').set(auth(t.admin.accessToken));
    const actions = logs.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['license.create', 'license.extend', 'license.status.suspended', 'license.status.revoked', 'device.release']));
  });

  it('hết hạn bản quyền thì không kích hoạt / gia hạn lease được', async () => {
    const [c] = await createLicense({ plan: 'standard', durationDays: 30, maxDevices: 1 });
    const teacher = await t.newTeacher();
    await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: c!.key, device: device('h') });
    await t.db.query("UPDATE licenses SET expires_at = now() - interval '1 minute' WHERE id = $1", [c!.license.id]);
    const lease = await t.api.post('/api/licenses/lease').set(auth(teacher.accessToken)).send({ device: device('h') });
    expect(lease.body.error.code).toBe('license_expired');
    const list = await t.api.get('/api/admin/licenses?status=expired').set(auth(t.admin.accessToken));
    expect(list.body.items.some((i: { id: string }) => i.id === c!.license.id)).toBe(true);
  });

  it('lease không vượt quá ngày hết hạn bản quyền', async () => {
    const [c] = await createLicense({ plan: 'standard', durationDays: 2, maxDevices: 1 });
    const teacher = await t.newTeacher();
    const a = await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: c!.key, device: device('i') });
    const v = verifyLease(a.body.lease, { trustedPublicKeys: [t.kp.publicKeyPem], deviceFingerprint: device('i').fingerprint });
    expect(v.ok && v.payload.leaseExpiresAt).toBe(a.body.license.expiresAt);
  });

  it('mã sai / định dạng sai', async () => {
    const teacher = await t.newTeacher();
    const bad = await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: 'EDU-00000-00000-00000-00000', device: device('j') });
    expect(bad.body.error.code).toBe('license_not_found');
    const fmt = await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: "x' OR 1=1 --", device: device('j') });
    expect(fmt.status).toBe(400);
  });

  it('trạng thái máy chủ, phiên bản, người dùng', async () => {
    const s = await t.api.get('/api/admin/status').set(auth(t.admin.accessToken));
    expect(s.status).toBe(200);
    expect(s.body.counts.licenses).toBeGreaterThan(0);
    const v = await t.api.post('/api/admin/versions').set(auth(t.admin.accessToken)).send({ version: '0.2.0', releaseNotes: 'Bản mới', downloadUrl: 'https://example.com/x.exe' });
    expect(v.status).toBe(201);
    await t.api.post('/api/admin/versions').set(auth(t.admin.accessToken)).send({ version: '0.1.5', minSupported: true });
    const latest = await t.api.get('/api/versions/latest?current=0.1.0');
    expect(latest.body).toMatchObject({ updateAvailable: true, updateRequired: true });
    expect(latest.body.latest.version).toBe('0.2.0');
    const users = await t.api.get('/api/admin/users?q=teacher').set(auth(t.admin.accessToken));
    expect(users.body.total).toBeGreaterThan(0);
    const logins = await t.api.get('/api/admin/login-events').set(auth(t.admin.accessToken));
    expect(logins.body.items.length).toBeGreaterThan(0);
    const usage = await t.api.get('/api/admin/usage-events').set(auth(t.admin.accessToken));
    expect(usage.body.items.some((i: { kind: string }) => i.kind === 'license.activate')).toBe(true);
  });
});
