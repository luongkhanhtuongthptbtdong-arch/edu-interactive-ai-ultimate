import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Mã hóa bí mật (API key AI) khi lưu CSDL: AES-256-GCM với khóa từ biến môi trường AI_KEYS_ENCRYPTION_KEY. */
export class SecretBox {
  private key: Buffer;
  constructor(base64Key: string) {
    this.key = Buffer.from(base64Key, 'base64');
    if (this.key.length !== 32) throw new Error('AI_KEYS_ENCRYPTION_KEY phải là 32 byte mã hóa base64');
  }
  seal(plain: string, aad: string) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(aad));
    const ciphertext = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return { ciphertext, iv, authTag: c.getAuthTag() };
  }
  open(box: { ciphertext: Buffer; iv: Buffer; authTag: Buffer }, aad: string): string {
    const d = createDecipheriv('aes-256-gcm', this.key, box.iv);
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(box.authTag);
    return Buffer.concat([d.update(box.ciphertext), d.final()]).toString('utf8');
  }
}
