import { describe, expect, it } from 'vitest';
import type { Question } from '@edu/ai-engine';
import { latexToText, mathTextToPlain } from '../src/latex-text';
import { questionSlideBoxes } from '../src/content';

describe('latexToText', () => {
  it('công thức phổ thông thành chữ Unicode đọc được', () => {
    expect(latexToText('x^2 + y^2 = r^2')).toBe('x² + y² = r²');
    expect(latexToText('\\frac{a+b}{2}')).toBe('(a+b)/2');
    expect(latexToText('\\frac{1}{2}')).toBe('1/2');
    expect(latexToText('\\sqrt{b^2-4ac}')).toBe('√(b²-4ac)');
    expect(latexToText('\\sqrt[3]{x}')).toBe('∛x');
    expect(latexToText('x_1 \\cdot x_2 \\le \\pi')).toBe('x₁ · x₂ ≤ π');
    expect(latexToText('\\int_0^1 2x\\,dx')).toBe('∫₀¹ 2x dx');
    expect(latexToText('x \\in \\mathbb{R}')).toBe('x ∈ ℝ');
    expect(latexToText('e^{x+1}')).toBe('eˣ⁺¹');
    expect(latexToText('a^{2k}')).toBe('a^(2k)');
    expect(latexToText('\\sin x + \\cos x')).toBe('sin x + cos x');
    expect(latexToText("f'(x)")).toBe('f′(x)');
  });
  it('văn bản có $...$', () => {
    expect(mathTextToPlain('Giải $x^2 = 4$ trên $\\mathbb R$.')).toBe('Giải x² = 4 trên ℝ.');
  });
});

describe('questionSlideBoxes', () => {
  it('không bao giờ chứa đáp án / lời giải', () => {
    const q: Question = { type: 'true_false', level: 'thong_hieu', stem: 'Cho $y=x^3$', explanation: 'BÍ MẬT', statements: [{ text: 'Đồng biến', correct: true }, { text: 'Có cực trị', correct: false }] };
    const text = questionSlideBoxes(q, 2, null).map((b) => b.text).join('\n');
    expect(text).toContain('Câu 2');
    expect(text).toContain('a) Đồng biến');
    expect(text).not.toContain('BÍ MẬT');
    const s: Question = { type: 'short_answer', level: 'van_dung', stem: 'Tính $3^2$', answer: '9', explanation: '' };
    expect(questionSlideBoxes(s, 1, null).map((b) => b.text).join('\n')).not.toMatch(/\b9\b/);
  });
  it('câu ghép đôi dùng đúng thứ tự cột phải của phiên', () => {
    const q: Question = { type: 'matching', level: 'nhan_biet', stem: 'Ghép', explanation: '', pairs: [{ left: 'Na', right: 'Natri' }, { left: 'K', right: 'Kali' }, { left: 'Ca', right: 'Canxi' }] };
    const boxes = questionSlideBoxes(q, 1, [2, 0, 1]);
    expect(boxes[3]!.text).toBe('A. Canxi\nB. Natri\nC. Kali');
    for (const b of boxes) expect(b.left + b.width).toBeLessThanOrEqual(960);
  });
});
