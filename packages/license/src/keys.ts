import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Sinh mã bản quyền ngẫu nhiên an toàn: EDU-XXXXX-XXXXX-XXXXX-XXXXX (100 bit entropy). */
export function generateLicenseKey(): string {
  const bytes = randomBytes(20);
  let chars = '';
  for (const b of bytes) chars += CROCKFORD[b & 31];
  return `EDU-${chars.slice(0, 5)}-${chars.slice(5, 10)}-${chars.slice(10, 15)}-${chars.slice(15, 20)}`;
}

/** Máy chủ chỉ lưu SHA-256 của mã bản quyền, không lưu mã gốc. */
export function hashLicenseKey(key: string): string {
  return createHash('sha256').update(key.trim().toUpperCase()).digest('hex');
}

export function licenseKeyHint(key: string): string {
  return key.slice(-5);
}

export interface Ed25519KeyPairPem {
  publicKeyPem: string;
  privateKeyPem: string;
  keyId: string;
}

export function keyIdForPublicKey(publicKeyPem: string): string {
  return createHash('sha256').update(publicKeyPem.trim()).digest('hex').slice(0, 16);
}

export function generateSigningKeyPair(): Ed25519KeyPairPem {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  return { publicKeyPem, privateKeyPem, keyId: keyIdForPublicKey(publicKeyPem) };
}
