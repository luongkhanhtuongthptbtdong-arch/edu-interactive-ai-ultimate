import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDb } from '../electron/local-db.js';
import { LibraryStore, fold, kindOf } from '../electron/library-store.js';

const wasm = resolve(import.meta.dirname, '../node_modules/sql.js/dist/sql-wasm.wasm');
const fx = (f: string) => resolve(import.meta.dirname, '../../../tests/fixtures', f);

describe('fold (bỏ dấu, giữ độ dài)', () => {
  it('chuẩn hóa tiếng Việt', () => {
    expect(fold('Tam Giác Đều ổn định')).toBe('tam giac deu on dinh');
    for (const s of ['Phương trình bậc hai', 'Đường tròn 😀 x²']) expect(fold(s).length).toBe(s.length);
  });
  it('kindOf theo danh sách trắng', () => {
    expect(kindOf('a.PDF')).toBe('document');
    expect(kindOf('b.jpg')).toBe('image');
    expect(kindOf('c.exe')).toBeNull();
    expect(kindOf('d.js')).toBeNull();
  });
});

describe('LibraryStore', () => {
  it('nhập, chống trùng, tìm không dấu, OCR text, sửa, xóa; còn dữ liệu khi mở lại', async () => {
    const root = mkdtempSync(join(tmpdir(), 'edu-lib-'));
    const dir = join(root, 'library');
    const file = join(root, 'db.sqlite');
    const evil = join(root, 'virus.exe');
    writeFileSync(evil, 'MZ');
    let db = await LocalDb.open(file, wasm);
    let lib = new LibraryStore(db, dir);

    const r = await lib.importFiles([fx('sample.docx'), fx('sample.pptx'), fx('sample.pdf'), fx('problem.png'), evil, fx('sample.docx')], { subject: 'Toán', grade: 10 });
    expect(r.added.map((a) => a.kind)).toEqual(['document', 'document', 'document', 'image']);
    expect(r.skipped).toEqual([
      { fileName: 'virus.exe', reason: 'Định dạng không được hỗ trợ' },
      { fileName: 'sample.docx', reason: 'Đã có trong thư viện ("sample")' },
    ]);
    expect(readdirSync(dir)).toHaveLength(4);
    expect(r.added[0]!.textSource).toBe('extract');
    expect(r.added[3]!.textSource).toBe('none');

    // tìm theo nội dung, không dấu, tiền tố
    const hits = lib.list({ q: 'ham so bac hai' });
    expect(hits.map((h) => h.fileName)).toContain('sample.docx');
    expect(hits[0]!.snippet).toMatch(/Hàm số bậc hai/);
    expect(lib.list({ q: 'Phương trình' }).map((h) => h.fileName)).toEqual(['sample.pptx']);
    expect(lib.list({ q: 'khongcotukhoanay' })).toEqual([]);
    expect(lib.list({ kind: 'image' })).toHaveLength(1);
    expect(lib.list({ q: '" OR 1=1 --' })).toEqual([]); // ký tự đặc biệt không phá truy vấn

    // chữ OCR của ảnh được tìm thấy
    const img = r.added[3]!;
    expect(lib.list({ q: 'vuong tai' })).toEqual([]);
    lib.setText(img.id, 'Cho tam giác ABC vuông tại A', 'ocr', 'OCR 94%');
    expect(lib.list({ q: 'vuong tai' }).map((h) => h.id)).toEqual([img.id]);

    // sửa thông tin → tìm theo thẻ mới
    lib.update(img.id, { title: 'Đề hình học', subject: 'Toán', grade: 9, tags: 'pythago, hình học' });
    expect(lib.list({ q: 'pythago' })[0]!.title).toBe('Đề hình học');
    expect(lib.facets()).toEqual({ subjects: ['Toán'], count: 4 });

    db.close();
    db = await LocalDb.open(file, wasm);
    lib = new LibraryStore(db, dir);
    expect(lib.list({ q: 'pythago' })).toHaveLength(1);
    const p = lib.filePath(img.id);
    await lib.delete(img.id);
    expect(existsSync(p)).toBe(false);
    expect(lib.list({ q: 'pythago' })).toEqual([]);
    expect(() => lib.get(img.id)).toThrow(/Không tìm thấy/);
  });
});
