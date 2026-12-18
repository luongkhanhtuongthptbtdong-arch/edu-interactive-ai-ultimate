import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalDb } from '../electron/local-db.js';
import { ContentStore } from '../electron/content-store.js';

const wasm = resolve(import.meta.dirname, '../node_modules/sql.js/dist/sql-wasm.wasm');
const mcq = { type: 'mcq' as const, level: 'nhan_biet' as const, stem: 'Đỉnh parabol $y=x^2$?', options: ['(0;0)', '(1;1)', '(0;1)', '(1;0)'], answerIndex: 0, explanation: '' };

describe('ContentStore (SQLite cục bộ)', () => {
  it('lưu, lọc, xuất, nhập câu hỏi; dữ liệu còn sau khi mở lại', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'edu-cs-')), 'db.sqlite');
    let db = await LocalDb.open(file, wasm);
    let s = new ContentStore(db);
    const ids = s.saveQuestions([
      { subject: 'Toán', grade: 10, chapter: 'Hàm số', question: mcq, source: 'ai' },
      { subject: 'Toán', grade: 10, chapter: 'Hàm số', question: { type: 'short_answer', level: 'van_dung', stem: '2+3?', answer: '5', explanation: '' } },
      { subject: 'Vật lí', grade: 11, question: { type: 'true_false', level: 'thong_hieu', stem: 'Xét', statements: [{ text: 'a', correct: true }], explanation: '' } },
    ]);
    expect(ids).toHaveLength(3);
    expect(s.listQuestions({ subject: 'Toán' })).toHaveLength(2);
    expect(s.listQuestions({ level: 'van_dung' })[0]!.question).toMatchObject({ answer: '5' });
    expect(s.listQuestions({ q: 'parabol' })).toHaveLength(1);
    expect(s.facets().total).toBe(3);
    const exported = s.exportQuestions({ subject: 'Toán' });
    s.deleteQuestions(ids);
    expect(s.facets().total).toBe(0);
    const res = s.importQuestions(JSON.parse(JSON.stringify(exported)));
    expect(res).toEqual({ imported: 2, errors: [] });
    db.close();

    db = await LocalDb.open(file, wasm);
    s = new ContentStore(db);
    expect(s.listQuestions({}).map((q) => q.source)).toEqual(['import', 'import']);
  });

  it('từ chối câu hỏi sai cấu trúc và file nhập sai định dạng', async () => {
    const db = await LocalDb.open(join(mkdtempSync(join(tmpdir(), 'edu-cs-')), 'db.sqlite'), wasm);
    const s = new ContentStore(db);
    expect(() => s.saveQuestions([{ subject: 'Toán', grade: 10, question: { type: 'mcq', level: 'nhan_biet', stem: 'x', options: ['a'] } }])).toThrow();
    expect(() => s.importQuestions({ format: 'khac', items: [] })).toThrow();
    const r = s.importQuestions({ format: 'edu-interactive.question-bank', version: 1, items: [{ subject: 'Toán', grade: 99, question: mcq }, { subject: 'Toán', grade: 9, question: mcq }] });
    expect(r.imported).toBe(1);
    expect(r.errors[0]!.index).toBe(0);
  });
});
