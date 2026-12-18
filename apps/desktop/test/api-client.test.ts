import { describe, expect, it } from 'vitest';
import { requestTimeoutMs, validateServerUrl } from '../electron/api-client.js';

describe('api-client', () => {
  it('yêu cầu AI được chờ lâu (mô hình thật chậm), API khác 20 giây', () => {
    expect(requestTimeoutMs('POST', '/api/ai/lesson-plan')).toBe(600_000);
    expect(requestTimeoutMs('post', '/api/ai/image-problem')).toBe(600_000);
    expect(requestTimeoutMs('GET', '/api/ai/status')).toBe(20_000);
    expect(requestTimeoutMs('POST', '/api/licenses/activate')).toBe(20_000);
  });
  it('máy chủ phải dùng HTTPS trừ mạng nội bộ', () => {
    expect(() => validateServerUrl('http://example.com')).toThrow(/HTTPS/);
    expect(() => validateServerUrl('https://example.com')).not.toThrow();
    expect(() => validateServerUrl('http://127.0.0.1:8787')).not.toThrow();
  });
});
