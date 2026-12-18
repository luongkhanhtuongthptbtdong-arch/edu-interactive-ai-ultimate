import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createOwnerKeyFile, generateSigningKeyPair, isOfflineLease, issueOfflineCode, LeaseSigner, machineCode, normalizeMachineCode,
  offlineDeviceId, parseOfflineCode, parseOwnerKeyFile, unlockOwnerKey, verifyLease, decodeLeasePayloadUnsafe,
} from '../src/index.js';

const fp = createHash('sha256').update('may-giao-vien-1').digest('hex');
const other = createHash('sha256').update('may-khac').digest('hex');
const DAY = 86_400_000;

describe('mã kích hoạt ngoại tuyến', () => {
  const kp = generateSigningKeyPair();
  const signer = new LeaseSigner(kp.privateKeyPem);
  const now = new Date('2026-09-01T00:00:00Z');

  it('mã máy: 20 ký tự hex, chuẩn hóa được khi gõ tay', () => {
    const mc = machineCode(fp);
    expect(mc).toMatch(/^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
    expect(normalizeMachineCode(mc.toLowerCase().replace(/-/g, ' '))).toBe(mc);
    expect(normalizeMachineCode('XYZ')).toBeNull();
    expect(offlineDeviceId(fp)).toBe('m:' + mc.replace(/-/g, ''));
  });

  it('ký, dán lại (có xuống dòng) và kiểm tra thành công trên đúng máy', () => {
    const { code, payload } = issueOfflineCode(signer, { machineCode: machineCode(fp), plan: 'standard', expiresAt: new Date(now.getTime() + 365 * DAY), now });
    expect(code.startsWith('EDU1.')).toBe(true);
    expect(isOfflineLease(payload)).toBe(true);
    const pasted = code.slice(0, 40) + '\n  ' + code.slice(40, 200) + ' \r\n' + code.slice(200);
    const lease = parseOfflineCode(pasted)!;
    const r = verifyLease(lease, { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: offlineDeviceId(fp), now: new Date(now.getTime() + 100 * DAY) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.plan).toBe('standard');
  });

  it('từ chối: máy khác, khóa lạ, sửa nội dung, hết hạn', () => {
    const { code } = issueOfflineCode(signer, { machineCode: machineCode(fp), plan: 'trial', expiresAt: new Date(now.getTime() + 7 * DAY), now });
    const lease = parseOfflineCode(code)!;
    const at = new Date(now.getTime() + DAY);
    expect(verifyLease(lease, { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: offlineDeviceId(other), now: at })).toMatchObject({ ok: false, reason: 'device_mismatch' });
    expect(verifyLease(lease, { trustedPublicKeys: [generateSigningKeyPair().publicKeyPem], deviceFingerprint: offlineDeviceId(fp), now: at })).toMatchObject({ ok: false, reason: 'unknown_key' });
    // Đổi gói trial -> pro trong payload: chữ ký không còn khớp.
    const p = decodeLeasePayloadUnsafe(lease)!;
    const forged = { ...lease, payload: Buffer.from(JSON.stringify({ ...p, plan: 'pro' })).toString('base64url') };
    expect(verifyLease(forged, { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: offlineDeviceId(fp), now: at })).toMatchObject({ ok: false, reason: 'bad_signature' });
    expect(verifyLease(lease, { trustedPublicKeys: [kp.publicKeyPem], deviceFingerprint: offlineDeviceId(fp), now: new Date(now.getTime() + 8 * DAY) })).toMatchObject({ ok: false, reason: 'license_expired' });
    expect(parseOfflineCode('EDU-ABCDE-FGHJK')).toBeNull();
    expect(parseOfflineCode('EDU1.a.b')).toBeNull();
  });

  it('không cấp mã với mã máy sai hoặc ngày hết hạn đã qua', () => {
    expect(() => issueOfflineCode(signer, { machineCode: '123', plan: 'pro', expiresAt: new Date(now.getTime() + DAY), now })).toThrow(/Mã máy/);
    expect(() => issueOfflineCode(signer, { machineCode: machineCode(fp), plan: 'pro', expiresAt: now, now })).toThrow(/hết hạn/);
  });
});

describe('khóa chủ sở hữu (mã hóa bằng mật khẩu)', () => {
  it('tạo, lưu dạng JSON, mở khóa đúng mật khẩu; sai mật khẩu bị từ chối', () => {
    expect(() => createOwnerKeyFile('ngan')).toThrow(/tối thiểu/);
    const file = createOwnerKeyFile('mật khẩu rất dài 2026');
    const text = JSON.stringify(file);
    expect(text).not.toMatch(/PRIVATE KEY/);
    const parsed = parseOwnerKeyFile(text);
    const signer = unlockOwnerKey(parsed, 'mật khẩu rất dài 2026');
    expect(signer.keyId).toBe(file.keyId);
    expect(signer.publicKeyPem()).toBe(file.publicKeyPem);
    expect(() => unlockOwnerKey(parsed, 'mật khẩu sai 123456')).toThrow(/Sai mật khẩu/);
    const tampered = { ...parsed, cipher: { ...parsed.cipher, data: Buffer.from('x'.repeat(40)).toString('base64') } };
    expect(() => unlockOwnerKey(tampered, 'mật khẩu rất dài 2026')).toThrow(/Sai mật khẩu/);
    expect(() => parseOwnerKeyFile('{"format":"khac"}')).toThrow(/không phải khóa/);
  });
});
