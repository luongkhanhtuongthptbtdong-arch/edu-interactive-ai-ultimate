import { describe, expect, it } from 'vitest';
import {
  gradeItem, isSurvey, liveAnswerSchema, liveItemSchema, normalizeWord, revealItem, toStudentItem, validateSurveyAnswer, wordFrequencies,
  type Survey,
} from '../src/index.js';

describe('hoạt động tương tác (khảo sát)', () => {
  it('nhận cả câu hỏi có đáp án lẫn khảo sát', () => {
    const poll = liveItemSchema.parse({ type: 'poll', stem: 'Em thích hình nào?', options: ['Tròn', 'Vuông'] });
    const wc = liveItemSchema.parse({ type: 'word_cloud', stem: 'Một từ về hàm số' });
    const mcq = liveItemSchema.parse({ type: 'mcq', level: 'nhan_biet', stem: '1+1=?', options: ['1', '2'], answerIndex: 1 });
    expect(isSurvey(poll)).toBe(true);
    expect(wc).toMatchObject({ maxWords: 1 });
    expect(isSurvey(mcq)).toBe(false);
    expect(() => liveItemSchema.parse({ type: 'poll', stem: 'x', options: ['a'] })).toThrow();
  });

  it('khảo sát không có điểm, không có đúng/sai, không lộ đáp án', () => {
    const poll = liveItemSchema.parse({ type: 'poll', stem: 'Chọn', options: ['A', 'B', 'C'] }) as Survey;
    expect(gradeItem(poll, { type: 'poll', choice: 2 }, 1)).toEqual({ score: 0, maxScore: 0, isCorrect: null });
    expect(revealItem(poll)).toEqual({ text: '', explanation: '' });
    expect(toStudentItem(poll)).toEqual({ type: 'poll', stem: 'Chọn', options: ['A', 'B', 'C'] });
    expect(validateSurveyAnswer(poll, { type: 'poll', choice: 3 })).toMatch(/không tồn tại/);
    expect(() => gradeItem(poll, { type: 'open_text', text: 'x' }, 1)).toThrow();
  });

  it('câu trắc nghiệm vẫn chấm như cũ', () => {
    const mcq = liveItemSchema.parse({ type: 'mcq', level: 'nhan_biet', stem: '1+1=?', options: ['1', '2'], answerIndex: 1 });
    expect(gradeItem(mcq, { type: 'mcq', choice: 1 }, 0.25)).toEqual({ score: 0.25, maxScore: 0.25, isCorrect: true });
    expect(toStudentItem(mcq)).toEqual({ type: 'mcq', stem: '1+1=?', options: ['1', '2'] });
  });

  it('đám mây từ: giới hạn số từ, gộp hoa/thường và dấu câu, mỗi em tính một lần', () => {
    const wc = liveItemSchema.parse({ type: 'word_cloud', stem: 'Từ khóa', maxWords: 2 }) as Survey;
    expect(validateSurveyAnswer(wc, { type: 'word_cloud', words: ['a', 'b', 'c'] })).toMatch(/tối đa 2/);
    expect(liveAnswerSchema.safeParse({ type: 'word_cloud', words: [] }).success).toBe(false);
    expect(normalizeWord('  Đồng Biến! ')).toBe('đồng biến');
    const f = wordFrequencies([['Đồng biến', 'đồng biến'], ['đồng biến.'], ['Nghịch biến'], ['ĐỒNG BIẾN']]);
    expect(f[0]).toEqual({ word: 'Đồng biến', count: 3 });
    expect(f[1]).toEqual({ word: 'Nghịch biến', count: 1 });
  });
});
