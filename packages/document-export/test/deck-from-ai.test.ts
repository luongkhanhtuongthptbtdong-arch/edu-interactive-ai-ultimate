import { describe, expect, it } from 'vitest';
import { aiDeckSchema, checkDeck } from '@edu/ai-engine';
import { deckFromAi, deckSchema, isInteractiveSlide, studentSafeSlide } from '../src/index.js';

const ai = aiDeckSchema.parse({
  title: 'Hàm số bậc hai',
  slides: [
    { kind: 'title', title: 'Hàm số bậc hai', subtitle: 'Toán 10' },
    { kind: 'activity', title: 'Khởi động', item: { type: 'word_cloud', stem: 'Em nghĩ tới từ gì?', maxWords: 2 } },
    { kind: 'content', title: 'Định nghĩa', bullets: ['$y = ax^2 + bx + c$', 'Điều kiện $a \\ne 0$'], notes: 'Hỏi lớp' },
    { kind: 'two_column', title: 'So sánh', left: ['$a>0$: quay lên'], right: ['$a<0$: quay xuống'] },
    { kind: 'activity', title: 'Câu 1', item: { type: 'mcq', level: 'nhan_biet', stem: 'Chọn hàm bậc hai', options: ['$y=x$', '$y=x^2$', '$y=1$', '$y=2x$'], answerIndex: 1, explanation: 'Có $x^2$' } },
  ],
});

describe('Bài trình chiếu do AI soạn', () => {
  it('chuyển thành Deck hợp lệ, hoạt động là slide tương tác, đáp án chỉ ở ghi chú', () => {
    const d = deckFromAi(ai, { subject: 'Toán', grade: 10 });
    expect(() => deckSchema.parse(d)).not.toThrow();
    expect(d.slides.map((s) => s.layout)).toEqual(['title', 'activity', 'content', 'two_column', 'activity']);
    expect(d.slides[2]!.body).toBe('- $y = ax^2 + bx + c$\n- Điều kiện $a \\ne 0$');
    expect(d.slides.filter(isInteractiveSlide)).toHaveLength(2);
    expect(d.slides[4]!.notes).toContain('Đáp án: B');
    const forPhone = studentSafeSlide(d.slides[4]!);
    expect(JSON.stringify(forPhone)).not.toContain('Đáp án');
  });
  it('kiểm tra tất định báo lỗi đáp án và thiếu hoạt động', () => {
    const bad = aiDeckSchema.parse({ ...ai, slides: [...ai.slides.slice(0, 4), { kind: 'activity', title: 'x', item: { type: 'mcq', level: 'nhan_biet', stem: 'Đề', options: ['A', 'B', 'C', 'D'], answerIndex: 7 } }] });
    const issues = checkDeck(bad, ['word_cloud', 'mcq', 'mcq']);
    expect(issues).toContainEqual(expect.objectContaining({ slide: 5, severity: 'error' }));
    expect(issues.some((i) => /2\/3 hoạt động/.test(i.message))).toBe(true);
  });
});
