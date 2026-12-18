import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractDocument } from '../electron/doc-extract.js';

const fx = (f: string) => resolve(import.meta.dirname, '../../../tests/fixtures', f);

describe('trích văn bản tài liệu cục bộ', () => {
  it('DOCX', async () => {
    const r = await extractDocument(fx('sample.docx'));
    expect(r.kind).toBe('docx');
    expect(r.text).toContain('Hàm số bậc hai có dạng y = ax² + bx + c với a ≠ 0.');
  });
  it('PPTX theo thứ tự slide, kèm ghi chú', async () => {
    const r = await extractDocument(fx('sample.pptx'));
    expect(r.pages).toBe(2);
    expect(r.text.indexOf('Phương trình bậc hai')).toBeLessThan(r.text.indexOf('Giải x² − 5x + 6 = 0'));
    expect(r.text).toContain('Δ = b² − 4ac');
    expect(r.text).toContain('[Ghi chú] Ghi chú cho Ví dụ');
  });
  it('PDF nhiều trang, tiếng Việt', async () => {
    const r = await extractDocument(fx('sample.pdf'));
    expect(r.pages).toBe(2);
    expect(r.text).toContain('Định lí Pi-ta-go');
    expect(r.text).toContain('--- Trang 2 ---');
    expect(r.warning).toBeUndefined();
  });
  it('từ chối định dạng không hỗ trợ', async () => {
    await expect(extractDocument(fx('../../package.json'))).rejects.toThrow(/Định dạng chưa hỗ trợ/);
  });
});
