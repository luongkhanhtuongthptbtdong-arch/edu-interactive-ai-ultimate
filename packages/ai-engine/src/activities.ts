import { z } from 'zod';
import { questionSchema, TYPE_LABELS, type Question } from './questions.js';
import {
  gradeAnswer, revealAnswer, studentAnswerSchema, toStudentQuestion,
  type GradeResult, type StudentAnswer, type StudentQuestion,
} from './grading.js';

/**
 * Hoạt động tương tác trong lớp học trực tiếp / bài trình chiếu.
 * - Câu hỏi có đáp án (6 dạng của ngân hàng câu hỏi): chấm tự động như cũ.
 * - Khảo sát (bình chọn, đám mây từ, trả lời mở): KHÔNG có đáp án đúng, KHÔNG tính điểm —
 *   dùng để khởi động, thu ý kiến, kiểm tra nhanh mức hiểu bài.
 */

export const SURVEY_TYPES = ['poll', 'word_cloud', 'open_text'] as const;
export type SurveyType = (typeof SURVEY_TYPES)[number];

const stem = z.string().trim().min(1, 'Hãy nhập câu hỏi').max(2000);
export const surveySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('poll'), stem, options: z.array(z.string().trim().min(1, 'Phương án không được để trống').max(300)).min(2).max(8) }),
  /** Mỗi học sinh gửi tối đa maxWords từ/cụm từ ngắn. */
  z.object({ type: z.literal('word_cloud'), stem, maxWords: z.number().int().min(1).max(3).default(1) }),
  z.object({ type: z.literal('open_text'), stem }),
]);
export type Survey = z.infer<typeof surveySchema>;

export const liveItemSchema = z.discriminatedUnion('type', [...questionSchema.options, ...surveySchema.options]);
export type LiveItem = Question | Survey;
export type LiveItemType = LiveItem['type'];

export const SURVEY_LABELS: Record<SurveyType, string> = {
  poll: 'Bình chọn (không chấm điểm)',
  word_cloud: 'Đám mây từ',
  open_text: 'Trả lời mở (không chấm điểm)',
};
export const ITEM_LABELS: Record<LiveItemType, string> = { ...TYPE_LABELS, ...SURVEY_LABELS };

export function isSurvey(item: LiveItem): item is Survey {
  return (SURVEY_TYPES as readonly string[]).includes(item.type);
}

export const WORD_MAX = 40;
const surveyAnswerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('poll'), choice: z.number().int().min(0).max(7) }),
  z.object({ type: z.literal('word_cloud'), words: z.array(z.string().trim().min(1).max(WORD_MAX)).min(1).max(3) }),
  z.object({ type: z.literal('open_text'), text: z.string().trim().min(1).max(1000) }),
]);
export const liveAnswerSchema = z.discriminatedUnion('type', [...studentAnswerSchema.options, ...surveyAnswerSchema.options]);
export type SurveyAnswer = z.infer<typeof surveyAnswerSchema>;
export type LiveAnswer = StudentAnswer | SurveyAnswer;

export type StudentSurvey =
  | { type: 'poll'; stem: string; options: string[] }
  | { type: 'word_cloud'; stem: string; maxWords: number }
  | { type: 'open_text'; stem: string };
export type StudentItem = StudentQuestion | StudentSurvey;

/** Nội dung gửi cho học sinh (không có đáp án). */
export function toStudentItem(item: LiveItem, rightOrder?: number[]): StudentItem {
  switch (item.type) {
    case 'poll': return { type: 'poll', stem: item.stem, options: [...item.options] };
    case 'word_cloud': return { type: 'word_cloud', stem: item.stem, maxWords: item.maxWords };
    case 'open_text': return { type: 'open_text', stem: item.stem };
    default: return toStudentQuestion(item, rightOrder);
  }
}

/** Kiểm tra bài làm khớp cấu trúc hoạt động. Trả về thông báo lỗi hoặc null. */
export function validateSurveyAnswer(item: Survey, a: LiveAnswer): string | null {
  if (a.type !== item.type) return 'Dạng bài làm không khớp hoạt động';
  switch (item.type) {
    case 'poll':
      return (a as Extract<SurveyAnswer, { type: 'poll' }>).choice < item.options.length ? null : 'Phương án không tồn tại';
    case 'word_cloud':
      return (a as Extract<SurveyAnswer, { type: 'word_cloud' }>).words.length <= item.maxWords ? null : `Chỉ gửi tối đa ${item.maxWords} từ`;
    case 'open_text':
      return null;
  }
}

/** Chấm: khảo sát không tính điểm (0/0, không có đúng/sai); câu hỏi chấm như ngân hàng câu hỏi. */
export function gradeItem(item: LiveItem, answer: LiveAnswer, points: number, rightOrder?: number[]): GradeResult {
  if (answer.type !== item.type) throw new Error(`Bài làm dạng ${answer.type} không khớp hoạt động dạng ${item.type}`);
  if (isSurvey(item)) return { score: 0, maxScore: 0, isCorrect: null };
  return gradeAnswer(item, answer as StudentAnswer, points, rightOrder);
}

export function revealItem(item: LiveItem, rightOrder?: number[]): { text: string; explanation: string } {
  if (isSurvey(item)) return { text: '', explanation: '' };
  return revealAnswer(item, rightOrder);
}

/** Chuẩn hóa một từ trong đám mây từ: NFC, gọn khoảng trắng, bỏ dấu câu ở hai đầu, không phân biệt hoa thường. */
const tidyWord = (w: string) =>
  w
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s"'“”‘’.,;:!?()[\]{}-]+|[\s"'“”‘’.,;:!?()[\]{}-]+$/g, '');
export function normalizeWord(w: string): string {
  return tidyWord(w).toLocaleLowerCase('vi');
}

/** Đếm tần suất từ (gộp chữ hoa/thường); hiển thị cách viết gặp nhiều nhất. Sắp theo số lần giảm dần. */
export function wordFrequencies(answers: string[][], limit = 80): { word: string; count: number }[] {
  const groups = new Map<string, { count: number; forms: Map<string, number> }>();
  for (const words of answers) {
    // Một học sinh gửi trùng một từ nhiều lần chỉ tính một lần.
    const seen = new Set<string>();
    for (const raw of words) {
      const key = normalizeWord(raw);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const form = tidyWord(raw);
      const g = groups.get(key) ?? { count: 0, forms: new Map<string, number>() };
      g.count++;
      g.forms.set(form, (g.forms.get(form) ?? 0) + 1);
      groups.set(key, g);
    }
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, word: [...g.forms.entries()].sort((a, b) => b[1] - a[1])[0]![0] /* hòa: cách viết gặp trước */, count: g.count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'vi'))
    .slice(0, limit)
    .map(({ word, count }) => ({ word, count }));
}
