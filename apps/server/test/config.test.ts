import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { generateSigningKeyPair } from '@edu/license';

const base = {
  DATABASE_URL: 'postgres://x@localhost/db',
  JWT_SECRET: 'x'.repeat(40),
  LICENSE_SIGNING_PRIVATE_KEY: generateSigningKeyPair().privateKeyPem,
};

describe('loadConfig', () => {
  it('coi biến để trống như chưa đặt (sao chép nguyên .env.example)', () => {
    const c = loadConfig({ ...base, OPENAI_BASE_URL: '', GEMINI_BASE_URL: ' ', AI_KEYS_ENCRYPTION_KEY: '', TLS_CERT_FILE: '', PORT: '' });
    expect(c.OPENAI_BASE_URL).toBeUndefined();
    expect(c.AI_KEYS_ENCRYPTION_KEY).toBeUndefined();
    expect(c.PORT).toBe(8787);
    expect(c.AI_REQUEST_TIMEOUT_MS).toBe(180000);
  });
  it('vẫn báo lỗi rõ khi giá trị sai hoặc thiếu bắt buộc', () => {
    expect(() => loadConfig({ ...base, OPENAI_BASE_URL: 'not a url' })).toThrow(/OPENAI_BASE_URL/);
    expect(() => loadConfig({ ...base, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
  });
});
