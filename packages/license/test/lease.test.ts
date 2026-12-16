import { describe, expect, it } from 'vitest';
import { LICENSE_KEY_REGEX, type LeasePayload } from '@edu/shared';
import { LeaseSigner, generateLicenseKey, generateSigningKeyPair, hashLicenseKey, verifyLease } from '../src/index.js';

const kp = generateSigningKeyPair();
const signer = new LeaseSigner(kp.privateKeyPem);
const fp = 'a'.repeat(64);
const base = (over: Partial<LeasePayload> = {}): LeasePayload => ({
  v: 1,
  leaseId: 'l1',
  licenseId: 'lic1',
  userId: 'u1',
  plan: 'trial',
  deviceFingerprint: fp,
  maxDevices: 1,
  issuedAt: '2026-01-01T00:00:00.000Z',
  leaseExpiresAt: '2026-01-08T00:00:00.000Z',
  licenseExpiresAt: '2026-01-08T00:00:00.000Z',
  ...over,
});
const now = new Date('2026-01-02T00:00:00Z');

describe('license keys', () => {
  it('sinh mã đúng định dạng và không trùng', () => {
    const set = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const k = generateLicenseKey();
      expect(k).toMatch(LICENSE_KEY_REGEX);
      set.add(k);
    }
    expect(set.size).toBe(2000);
  });
  it('hash không phân biệt hoa thường/khoảng trắng', () => {
    expect(hashLicenseKey(' edu-abcde-12345-fghjk-67890 ')).toBe(hashLicenseKey('EDU-ABCDE-12345-FGHJK-67890'));
  });
});

describe('verifyLease', () => {
  it('chấp nhận lease hợp lệ', () => {
    const r = verifyLease(signer.sign(base()), { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.offlineRemainingMs).toBe(6 * 86400000);
  });
  it('từ chối chữ ký bị sửa', () => {
    const lease = signer.sign(base());
    const tampered = Buffer.from(JSON.stringify({ ...base(), plan: 'pro', licenseExpiresAt: '2099-01-01T00:00:00Z' })).toString('base64url');
    const r = verifyLease({ ...lease, payload: tampered }, { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now });
    expect(r).toMatchObject({ ok: false, reason: 'bad_signature' });
  });
  it('từ chối khóa không tin cậy', () => {
    const other = generateSigningKeyPair();
    const r = verifyLease(new LeaseSigner(other.privateKeyPem).sign(base()), { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now });
    expect(r).toMatchObject({ ok: false, reason: 'unknown_key' });
  });
  it('từ chối sai thiết bị', () => {
    const r = verifyLease(signer.sign(base()), { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: 'b'.repeat(64), now });
    expect(r).toMatchObject({ ok: false, reason: 'device_mismatch' });
  });
  it('hết hạn lease offline', () => {
    const r = verifyLease(signer.sign(base({ licenseExpiresAt: '2027-01-01T00:00:00Z' })), {
      trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now: new Date('2026-01-08T00:00:01Z'),
    });
    expect(r).toMatchObject({ ok: false, reason: 'lease_expired' });
  });
  it('hết hạn bản quyền', () => {
    const r = verifyLease(signer.sign(base()), { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now: new Date('2026-01-09T00:00:00Z') });
    expect(r).toMatchObject({ ok: false, reason: 'license_expired' });
  });
  it('phát hiện quay ngược đồng hồ', () => {
    const r = verifyLease(signer.sign(base()), {
      trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now, lastSeenAt: new Date('2026-01-05T00:00:00Z'),
    });
    expect(r).toMatchObject({ ok: false, reason: 'clock_rollback' });
    const r2 = verifyLease(signer.sign(base()), { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: fp, now: new Date('2025-12-31T00:00:00Z') });
    expect(r2).toMatchObject({ ok: false, reason: 'clock_rollback' });
  });
});
