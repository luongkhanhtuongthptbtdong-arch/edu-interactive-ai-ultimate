import { z } from 'zod';
import { questionSchema } from '@edu/ai-engine';
import { deckSchema } from '@edu/document-export';

export const SCORM_VERSIONS = ['1.2', '2004'] as const;
export type ScormVersion = (typeof SCORM_VERSIONS)[number];

/** Dạng câu chấm tự động được trong gói SCORM (tự luận cần người chấm nên không đưa vào). */
export const SCORM_QUESTION_TYPES = ['mcq', 'true_false', 'short_answer', 'fill_blank', 'matching'] as const;

export const scormInputSchema = z
  .object({
    version: z.enum(SCORM_VERSIONS),
    title: z.string().trim().min(1, 'Cần tiêu đề').max(200),
    description: z.string().trim().max(1000).default(''),
    /** Bài trình chiếu (tùy chọn). */
    deck: deckSchema.nullable().default(null),
    /** Bài kiểm tra cuối bài học (tùy chọn). */
    quiz: z
      .object({
        title: z.string().trim().min(1).max(200).default('Bài kiểm tra'),
        questions: z
          .array(z.object({ question: questionSchema, points: z.number().min(0).max(100).optional() }))
          .min(1, 'Bài kiểm tra cần ít nhất 1 câu')
          .max(100),
        /** Tỉ lệ điểm tối thiểu để Đạt (0–100). */
        passPercent: z.number().int().min(0).max(100).default(50),
        /** Sau khi nộp: hiện đáp án đúng + lời giải. */
        showAnswers: z.boolean().default(true),
        /** Cho phép làm lại trong cùng lần học. */
        allowRetry: z.boolean().default(true),
      })
      .nullable()
      .default(null),
  })
  .refine((v) => (v.deck?.slides.length ?? 0) > 0 || !!v.quiz, { message: 'Gói SCORM cần ít nhất bài trình chiếu hoặc bài kiểm tra' });

export type ScormInput = z.input<typeof scormInputSchema>;
export type ScormSpec = z.output<typeof scormInputSchema>;
