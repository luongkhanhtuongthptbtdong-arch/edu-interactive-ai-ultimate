import { describe, expect, it } from 'vitest';
import {
  answerMatches, gradeAnswer, makeRightOrder, parseNumber, revealAnswer, studentAnswerSchema, toStudentQuestion, trueFalseLadder,
  type Question,
} from '../src/index.js';

const mcq: Question = { type: 'mcq', level: 'nhan_biet', stem: 'Chọn số nguyên tố', explanation: '2 là số nguyên tố', options: ['1', '2', '4', '6'], answerIndex: 1 };
const tf: Question = {
  type: 'true_false', level: 'thong_hieu', stem: 'Xét hàm số', explanation: '',
  statements: [{ text: 'a', correct: true }, { text: 'b', correct: false }, { text: 'c', correct: true }, { text: 'd', correct: false }],
};
const sa: Question = { type: 'short_answer', level: 'van_dung', stem: 'Tính 3/2', explanation: '', answer: '1,5' };
const fb: Question = { type: 'fill_blank', level: 'nhan_biet', stem: 'H___O và C___', explanation: '', answers: ['2', 'O2'] };
const mt: Question = {
  type: 'matching', level: 'thong_hieu', stem: 'Ghép', explanation: '',
  pairs: [{ left: 'Na', right: 'Natri' }, { left: 'K', right: 'Kali' }, { left: 'Ca', right: 'Canxi' }],
};
const es: Question = { type: 'essay', level: 'van_dung_cao', stem: 'Chứng minh', explanation: '', rubric: [{ criterion: 'Đúng', points: 1 }], sampleAnswer: 'Bài giải mẫu' };

describe('grading', () => {
  it('không lộ đáp án trong câu hỏi gửi học sinh', () => {
    for (const q of [mcq, tf, sa, fb, mt, es]) {
      const s = JSON.stringify(toStudentQuestion(q, q.type === 'matching' ? [2, 0, 1] : undefined));
      expect(s).not.toMatch(/answerIndex|correct|"answer"|"answers"|explanation|rubric|sampleAnswer|pairs/);
    }
    expect(toStudentQuestion(fb)).toEqual({ type: 'fill_blank', stem: fb.stem, blanks: 2 });
    expect(toStudentQuestion(mt, [2, 0, 1])).toMatchObject({ right: ['Canxi', 'Natri', 'Kali'] });
  });

  it('chấm trắc nghiệm và Đúng/Sai theo thang 2025', () => {
    expect(gradeAnswer(mcq, { type: 'mcq', choice: 1 }, 0.25)).toEqual({ score: 0.25, maxScore: 0.25, isCorrect: true });
    expect(gradeAnswer(mcq, { type: 'mcq', choice: 0 }, 0.25).score).toBe(0);
    expect([0, 1, 2, 3, 4].map((k) => trueFalseLadder(k, 4))).toEqual([0, 0.1, 0.25, 0.5, 1]);
    expect(gradeAnswer(tf, { type: 'true_false', values: [true, false, true, false] }, 1).score).toBe(1);
    expect(gradeAnswer(tf, { type: 'true_false', values: [true, false, false, null] }, 1)).toEqual({ score: 0.25, maxScore: 1, isCorrect: false });
    expect(gradeAnswer(tf, { type: 'true_false', values: [false, true, false, true] }, 1).score).toBe(0);
  });

  it('so khớp số theo dấu phẩy/chấm và phân số, văn bản đã chuẩn hóa', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber(' -0.25 ')).toBe(-0.25);
    expect(parseNumber('3/2')).toBe(1.5);
    expect(parseNumber('1,5 cm')).toBeNull();
    expect(answerMatches('1.5', '1,5')).toBe(true);
    expect(answerMatches('3/2', '1,5')).toBe(true);
    expect(answerMatches('1.50', '1,5')).toBe(true);
    expect(answerMatches('1,6', '1,5')).toBe(false);
    expect(answerMatches('  O2 ', 'o2')).toBe(true);
    expect(answerMatches('$x = 2$', 'x=2')).toBe(true);
    expect(answerMatches('', 'x')).toBe(false);
    expect(gradeAnswer(sa, { type: 'short_answer', text: '1.5' }, 0.5).isCorrect).toBe(true);
  });

  it('chấm điền khuyết và ghép đôi theo tỉ lệ, tự luận chờ chấm tay', () => {
    expect(gradeAnswer(fb, { type: 'fill_blank', blanks: ['2', 'x'] }, 1)).toEqual({ score: 0.5, maxScore: 1, isCorrect: false });
    // Thứ tự hiển thị cột phải: [Canxi, Natri, Kali] => Na->1, K->2, Ca->0
    expect(gradeAnswer(mt, { type: 'matching', map: [1, 2, 0] }, 1, [2, 0, 1])).toEqual({ score: 1, maxScore: 1, isCorrect: true });
    expect(gradeAnswer(mt, { type: 'matching', map: [1, 0, null] }, 1, [2, 0, 1]).score).toBeCloseTo(0.333, 3);
    expect(gradeAnswer(es, { type: 'essay', text: 'abc' }, 2)).toEqual({ score: null, maxScore: 2, isCorrect: null });
    expect(() => gradeAnswer(mcq, { type: 'essay', text: 'x' }, 1)).toThrow();
  });

  it('hoán vị cột phải hợp lệ và không trùng thứ tự gốc; công bố đáp án', () => {
    for (let k = 0; k < 50; k++) {
      const o = makeRightOrder(4);
      expect([...o].sort()).toEqual([0, 1, 2, 3]);
      expect(o).not.toEqual([0, 1, 2, 3]);
    }
    expect(revealAnswer(mcq).text).toBe('B. 2');
    expect(revealAnswer(mt, [2, 0, 1]).text).toBe('1 – B; 2 – C; 3 – A');
    expect(studentAnswerSchema.safeParse({ type: 'mcq', choice: 9 }).success).toBe(false);
  });
});
