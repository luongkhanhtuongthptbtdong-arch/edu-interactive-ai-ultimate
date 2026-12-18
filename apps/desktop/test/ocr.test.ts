import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OcrService } from '../electron/ocr.js';

const desktop = join(__dirname, '..');
const dir = join(desktop, 'ocr-dist');
const fixture = (f: string) => readFileSync(join(desktop, '..', '..', 'tests', 'fixtures', f));
let ocr: OcrService;

beforeAll(() => {
  if (!existsSync(join(dir, 'ocr-worker.cjs'))) execSync('pnpm run build:electron', { cwd: desktop, stdio: 'ignore' });
  ocr = new OcrService({ dir, cacheDir: mkdtempSync(join(tmpdir(), 'ocr-cache-')) });
}, 120_000);
afterAll(() => ocr.terminate());

describe('OCR ngoại tuyến (Tesseract WASM)', () => {
  it('đủ tệp tài nguyên', () => expect(ocr.available()).toEqual({ ok: true }));
  it('nhận dạng đúng đề bài tiếng Việt có dấu', async () => {
    const r = await ocr.recognize(fixture('problem.png'));
    expect(r.text).toContain('Cho tam giác ABC vuông tại A');
    expect(r.text).toContain('AB = 6 cm và AC = 8 cm');
    expect(r.text).toContain('Tính độ dài cạnh BC');
    expect(r.confidence).toBeGreaterThan(80);
  }, 60_000);
  it('ảnh hỏng báo lỗi, không treo', async () => {
    await expect(ocr.recognize(Buffer.from('not an image'))).rejects.toBeTruthy();
    // worker vẫn dùng tiếp được sau lỗi
    const r = await ocr.recognize(fixture('problem.png'), ['vie']);
    expect(r.text).toContain('tam giác');
  }, 60_000);
  it('thiếu tài nguyên → báo rõ', () => {
    expect(new OcrService({ dir: '/nonexistent', cacheDir: tmpdir() }).available().reason).toMatch(/Thiếu tệp OCR/);
  });
});
