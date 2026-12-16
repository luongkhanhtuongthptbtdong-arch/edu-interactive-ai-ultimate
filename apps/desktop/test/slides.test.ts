import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { blankSlide, deckFromLesson, deckSchema, parseBody, quizSlideFromQuestion, slideHtml, type Deck } from '@edu/document-export';
import { LocalDb } from '../electron/local-db.js';
import { DeckStore } from '../electron/deck-store.js';
import { buildPptx, cssColorToHex, type MeasuredBox } from '../electron/slides-export.js';
import { safeFileName, uniqueDir } from '../electron/export-service.js';

const wasm = resolve(import.meta.dirname, '../node_modules/sql.js/dist/sql-wasm.wasm');

const deck = (): Deck =>
  deckSchema.parse({
    title: 'Hàm số',
    subject: 'Toán',
    grade: 10,
    slides: [
      { ...blankSlide('title'), title: 'Hàm số <b>bậc hai</b>', subtitle: 'Toán 10' },
      { ...blankSlide('content'), title: 'Định nghĩa', body: 'Hàm số $y=ax^2+bx+c$\n- Ý thứ nhất\n$$\\Delta = b^2-4ac$$\n\n- Ý thứ hai', notes: 'Nhấn mạnh $a \\ne 0$' },
      quizSlideFromQuestion({ type: 'mcq', level: 'nhan_biet', stem: 'Đỉnh của $y=x^2$?', options: ['$(0;0)$', '$(1;1)$', 'Không có', '$(0;1)$'], answerIndex: 0, explanation: 'Vì $-b/2a=0$' }),
    ],
  });

describe('slide HTML', () => {
  it('thoát chữ, đánh dấu vùng công thức, tách gạch đầu dòng / công thức khối', () => {
    const d = deck();
    const h0 = slideHtml(d.slides[0]!, 'light');
    expect(h0).toContain('Hàm số &lt;b&gt;bậc hai&lt;/b&gt;');
    expect(h0).not.toContain('<b>bậc');
    expect(parseBody(d.slides[1]!.body).map((b) => b.kind)).toEqual(['para', 'bullet', 'display', 'bullet']);
    const h1 = slideHtml(d.slides[1]!, 'navy', { number: 2, total: 3 });
    expect(h1).toContain('t-navy');
    expect(h1).toContain('data-k="b0" data-kind="para" data-math="1"');
    expect(h1).toContain('data-k="b1" data-kind="bullet">');
    expect(h1).toContain('class="katex-display"');
    expect(h1).toContain('2 / 3');
    const h2 = slideHtml(d.slides[2]!, 'light', { reveal: true });
    expect(h2).toContain('opt correct reveal');
    expect((h2.match(/class="opt[ "]/g) ?? []).length).toBe(4);
  });
  it('slide từ câu hỏi: đáp án + giải thích vào ghi chú', () => {
    expect(deck().slides[2]!.notes).toContain('Đáp án: A');
  });
  it('giáo án → slide chỉ từ nội dung giáo án', () => {
    const act = { name: 'Khởi động', objective: 'MT', content: 'Nội dung $x$', product: 'SP', organization: [{ step: 'B1', teacher: 'GV hỏi', students: 'HS trả lời' }] };
    const d = deckFromLesson(
      {
        title: 'Hàm số', objectives: { knowledge: ['Biết khái niệm'], competencies: ['Tư duy'], qualities: ['Chăm'] }, materials: { teacher: [], students: [] },
        activities: { warmUp: act, knowledge: [act], practice: act, application: act },
        worksheet: [{ question: 'Câu A', answer: 'Đáp B' }], differentiatedExercises: [], assessment: [], interactiveQuestions: [{ moment: 'Đầu', question: 'Vì sao?', expected: 'Vì thế' }], assumptions: [],
      },
      { subject: 'Toán', grade: 10 },
    );
    expect(d.slides[0]!.layout).toBe('title');
    expect(d.slides.length).toBe(1 + 1 + 4 * 2 + 1 + 1);
    const text = JSON.stringify(d.slides);
    expect(text).toContain('HS trả lời');
    expect(text).toContain('Đáp B'); // đáp án phiếu học tập chỉ trong ghi chú
    expect(d.slides.find((s) => s.title === 'Phiếu học tập')!.body).not.toContain('Đáp B');
  });
  it('schema từ chối dữ liệu xấu', () => {
    expect(() => deckSchema.parse({ title: '', slides: [] })).toThrow();
    expect(() => deckSchema.parse({ title: 'x', slides: [{ id: 'a', layout: 'video' }] })).toThrow();
  });
});

describe('DeckStore', () => {
  it('lưu, đọc, liệt kê, kiểm tra đáp án, xóa; còn sau khi mở lại', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'edu-deck-')), 'db.sqlite');
    let db = await LocalDb.open(file, wasm);
    let st = new DeckStore(db);
    const id = st.save(null, deck());
    expect(st.list()).toMatchObject([{ id, title: 'Hàm số', slideCount: 3 }]);
    const bad = deck();
    bad.slides[2]!.quiz!.answerIndex = 5;
    expect(() => st.save(id, bad)).toThrow(/đáp án nằm ngoài/);
    const dup = deck();
    dup.slides[1]!.id = dup.slides[0]!.id;
    expect(() => st.save(id, dup)).toThrow(/trùng/);
    expect(() => st.get('khong-phai-uuid')).toThrow();
    db.close();
    db = await LocalDb.open(file, wasm);
    st = new DeckStore(db);
    expect(st.get(id).deck.slides[1]!.title).toBe('Định nghĩa');
    st.delete(id);
    expect(st.list()).toEqual([]);
    db.close();
  });
});

describe('xuất PowerPoint (bộ đo giả lập)', () => {
  it('chữ thường → hộp chữ; công thức → ảnh + LaTeX trong ghi chú; đáp án trong ghi chú', async () => {
    const d = deck();
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
    const box = (k: string, extra: Partial<MeasuredBox> = {}): MeasuredBox => ({ k, kind: null, math: false, x: 96, y: 232, w: 1728, h: 52, fontPx: 40, color: 'rgb(30, 41, 59)', bold: false, align: 'left', ...extra });
    const measure = async (html: string) => {
      const keys = [...html.matchAll(/data-k="([^"]+)"/g)].map((m) => m[1]!);
      return keys.map((k) => box(k, { math: html.includes(`data-k="${k}"`) && new RegExp(`data-k="${k}"[^>]*data-math="1"`).test(html), png, kind: /data-kind="bullet"/.test(html.split(`data-k="${k}"`)[1]!.slice(0, 40)) ? 'bullet' : null }));
    };
    const r = await buildPptx(d, (s, i) => slideHtml(s, d.theme, { number: i + 1, total: 3 }), measure, async () => null);
    expect(r.mathImages).toBeGreaterThanOrEqual(3);
    const z = await JSZip.loadAsync(r.data);
    expect(Object.keys(z.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))).toHaveLength(3);
    const s2 = await z.file('ppt/slides/slide2.xml')!.async('string');
    expect(s2).toContain('<a:t>Định nghĩa</a:t>');
    expect(s2).toContain('<a:t>Ý thứ nhất</a:t>');
    expect(s2).toContain('<a:buChar');
    const notes = (await Promise.all(Object.keys(z.files).filter((f) => f.startsWith('ppt/notesSlides/notesSlide') && f.endsWith('.xml')).map((f) => z.file(f)!.async('string')))).join('');
    expect(notes).toContain('\\Delta = b^2-4ac');
    expect(notes).toContain('Đáp án: A');
    expect(notes).toContain('Nhấn mạnh');
  });
  it('màu CSS → hex', () => {
    expect(cssColorToHex('rgb(11, 31, 58)')).toBe('0B1F3A');
    expect(cssColorToHex('transparent', 'FFFFFF')).toBe('FFFFFF');
  });
});

describe('tên tệp xuất', () => {
  it('an toàn trên Windows', () => {
    expect(safeFileName('Đề: KT/giữa kì? <1>.')).toBe('Đề_ KT_giữa kì_ _1_');
    expect(safeFileName('CON')).toBe('_CON');
    expect(safeFileName('   ')).toBe('tai-lieu');
  });
  it('không ghi đè thư mục cũ', () => {
    const root = mkdtempSync(join(tmpdir(), 'edu-dir-'));
    const a = uniqueDir(root, 'De');
    expect(a).toBe(join(root, 'De'));
  });
});
