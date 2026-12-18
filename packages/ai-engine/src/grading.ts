import { z } from 'zod';
import type { Question, QuestionType } from './questions.js';

/**
 * Chấm điểm tự động cho lớp học trực tiếp.
 * - Câu hỏi gửi cho học sinh được "làm sạch": không bao giờ chứa đáp án, lời giải, thang chấm.
 * - Tự luận không chấm tự động (score = null, chờ giáo viên chấm).
 * - Mọi kết quả tự động đều có thể được giáo viên ghi đè thủ công.
 */

/** Dạng câu hỏi hiển thị cho học sinh (không có đáp án). */
export type StudentQuestion =
  | { type: 'mcq'; stem: string; options: string[] }
  | { type: 'true_false'; stem: string; statements: string[] }
  | { type: 'short_answer'; stem: string }
  | { type: 'essay'; stem: string }
  | { type: 'fill_blank'; stem: string; blanks: number }
  | { type: 'matching'; stem: string; left: string[]; right: string[] };

/** Hoán vị cột phải của câu ghép đôi: vị trí hiển thị -> chỉ số cặp gốc. */
export function makeRightOrder(n: number, rng: () => number = Math.random): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  // Tránh trường hợp hoán vị trùng thứ tự gốc (lộ đáp án) khi có thể.
  if (n > 1 && order.every((v, i) => v === i)) order.push(order.shift()!);
  return order;
}

export function toStudentQuestion(q: Question, rightOrder?: number[]): StudentQuestion {
  switch (q.type) {
    case 'mcq':
      return { type: 'mcq', stem: q.stem, options: [...q.options] };
    case 'true_false':
      return { type: 'true_false', stem: q.stem, statements: q.statements.map((s) => s.text) };
    case 'short_answer':
      return { type: 'short_answer', stem: q.stem };
    case 'essay':
      return { type: 'essay', stem: q.stem };
    case 'fill_blank':
      return { type: 'fill_blank', stem: q.stem, blanks: q.answers.length };
    case 'matching': {
      const order = validOrder(rightOrder, q.pairs.length) ? rightOrder! : q.pairs.map((_, i) => i);
      return { type: 'matching', stem: q.stem, left: q.pairs.map((p) => p.left), right: order.map((i) => q.pairs[i]!.right) };
    }
  }
}

const validOrder = (o: number[] | undefined, n: number) =>
  !!o && o.length === n && new Set(o).size === n && o.every((v) => Number.isInteger(v) && v >= 0 && v < n);

/** Bài làm của học sinh theo từng dạng (đã kiểm tra kích thước để chống dữ liệu rác). */
const text = z.string().max(5000);
export const studentAnswerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mcq'), choice: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal('true_false'), values: z.array(z.boolean().nullable()).min(1).max(6) }),
  z.object({ type: z.literal('short_answer'), text: z.string().max(500) }),
  z.object({ type: z.literal('essay'), text }),
  z.object({ type: z.literal('fill_blank'), blanks: z.array(z.string().max(300)).min(1).max(20) }),
  /** map[i] = vị trí (theo thứ tự hiển thị cột phải) được ghép với mục trái i, hoặc null. */
  z.object({ type: z.literal('matching'), map: z.array(z.number().int().min(0).max(9).nullable()).min(2).max(10) }),
]);
export type StudentAnswer = z.infer<typeof studentAnswerSchema>;

export interface GradeResult {
  /** null: chưa chấm tự động được (tự luận). */
  score: number | null;
  maxScore: number;
  isCorrect: boolean | null;
}

/** Thang điểm câu Đúng/Sai theo định dạng 2025 (4 ý): 1 ý = 10%, 2 ý = 25%, 3 ý = 50%, 4 ý = 100%. */
export function trueFalseLadder(correctCount: number, total: number): number {
  if (total === 4) return [0, 0.1, 0.25, 0.5, 1][correctCount] ?? 0;
  return total > 0 ? correctCount / total : 0;
}

/** Chuẩn hóa văn bản để so khớp: NFC, chữ thường, bỏ khoảng trắng thừa, bỏ dấu $ của LaTeX và dấu chấm câu cuối. */
export function normalizeAnswerText(s: string): string {
  return s
    .normalize('NFC')
    .replace(/\$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;]+$/, '')
    .trim()
    .toLowerCase();
}

/** Đọc số theo cách viết Việt Nam/quốc tế: "1,5", "1.5", "-0,25", "3/4". Trả null nếu không phải số thuần. */
export function parseNumber(s: string): number | null {
  const t = normalizeAnswerText(s).replace(/\s/g, '').replace(/−/g, '-');
  const frac = /^(-?\d+(?:[.,]\d+)?)\/(-?\d+(?:[.,]\d+)?)$/.exec(t);
  if (frac) {
    const a = Number(frac[1]!.replace(',', '.'));
    const b = Number(frac[2]!.replace(',', '.'));
    return b === 0 ? null : a / b;
  }
  if (!/^[-+]?\d+(?:[.,]\d+)?$/.test(t)) return null;
  return Number(t.replace(',', '.'));
}

/** So khớp đáp án dạng văn bản: bằng nhau về số (có dung sai làm tròn) hoặc trùng sau chuẩn hóa. */
export function answerMatches(given: string, expected: string): boolean {
  const a = parseNumber(given);
  const b = parseNumber(expected);
  if (a !== null && b !== null) return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  const g = normalizeAnswerText(given);
  return g.length > 0 && g.replace(/\s/g, '') === normalizeAnswerText(expected).replace(/\s/g, '');
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Chấm một câu. `points` là điểm tối đa của câu; `rightOrder` chỉ dùng cho câu ghép đôi.
 * Ném lỗi nếu dạng bài làm khác dạng câu hỏi.
 */
export function gradeAnswer(q: Question, answer: StudentAnswer, points: number, rightOrder?: number[]): GradeResult {
  if (answer.type !== q.type) throw new Error(`Bài làm dạng ${answer.type} không khớp câu hỏi dạng ${q.type}`);
  const full = (ok: boolean): GradeResult => ({ score: ok ? points : 0, maxScore: points, isCorrect: ok });
  switch (q.type) {
    case 'mcq': {
      const a = answer as Extract<StudentAnswer, { type: 'mcq' }>;
      return full(a.choice === q.answerIndex);
    }
    case 'true_false': {
      const a = answer as Extract<StudentAnswer, { type: 'true_false' }>;
      const n = q.statements.length;
      const correct = q.statements.filter((s, i) => a.values[i] === s.correct).length;
      return { score: round(points * trueFalseLadder(correct, n)), maxScore: points, isCorrect: correct === n };
    }
    case 'short_answer': {
      const a = answer as Extract<StudentAnswer, { type: 'short_answer' }>;
      return full(answerMatches(a.text, q.answer));
    }
    case 'fill_blank': {
      const a = answer as Extract<StudentAnswer, { type: 'fill_blank' }>;
      const n = q.answers.length;
      const correct = q.answers.filter((exp, i) => answerMatches(a.blanks[i] ?? '', exp)).length;
      return { score: round((points * correct) / n), maxScore: points, isCorrect: correct === n };
    }
    case 'matching': {
      const a = answer as Extract<StudentAnswer, { type: 'matching' }>;
      const n = q.pairs.length;
      const order = validOrder(rightOrder, n) ? rightOrder! : q.pairs.map((_, i) => i);
      // Mục trái i đúng khi vị trí hiển thị được chọn ứng với cặp gốc i.
      const correct = q.pairs.filter((_, i) => {
        const shown = a.map[i];
        return shown !== null && shown !== undefined && order[shown] === i;
      }).length;
      return { score: round((points * correct) / n), maxScore: points, isCorrect: correct === n };
    }
    case 'essay':
      return { score: null, maxScore: points, isCorrect: null };
  }
}

/** Đáp án đúng ở dạng hiển thị được (dùng khi giáo viên công bố đáp án). */
export function revealAnswer(q: Question, rightOrder?: number[]): { text: string; explanation: string } {
  const letters = 'ABCDEF';
  let t: string;
  switch (q.type) {
    case 'mcq':
      t = `${letters[q.answerIndex]}. ${q.options[q.answerIndex] ?? ''}`;
      break;
    case 'true_false':
      t = q.statements.map((s, i) => `${'abcdef'[i]}) ${s.correct ? 'Đúng' : 'Sai'}`).join('; ');
      break;
    case 'short_answer':
      t = q.answer;
      break;
    case 'fill_blank':
      t = q.answers.map((a, i) => `(${i + 1}) ${a}`).join('; ');
      break;
    case 'matching': {
      const order = validOrder(rightOrder, q.pairs.length) ? rightOrder! : q.pairs.map((_, i) => i);
      t = q.pairs.map((_, i) => `${i + 1} – ${letters[order.indexOf(i)]}`).join('; ');
      break;
    }
    case 'essay':
      t = q.sampleAnswer;
      break;
  }
  return { text: t, explanation: q.explanation };
}

export const AUTO_GRADED: Record<QuestionType, boolean> = {
  mcq: true, true_false: true, short_answer: true, fill_blank: true, matching: true, essay: false,
};
