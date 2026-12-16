import { z } from 'zod';

export const QUESTION_LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung', 'van_dung_cao'] as const;
export const QUESTION_TYPES = ['mcq', 'true_false', 'short_answer', 'essay', 'matching', 'fill_blank'] as const;
export type QuestionLevel = (typeof QUESTION_LEVELS)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const LEVEL_LABELS: Record<QuestionLevel, string> = {
  nhan_biet: 'Nhận biết', thong_hieu: 'Thông hiểu', van_dung: 'Vận dụng', van_dung_cao: 'Vận dụng cao',
};
export const TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Trắc nghiệm nhiều lựa chọn', true_false: 'Đúng/Sai', short_answer: 'Trả lời ngắn', essay: 'Tự luận', matching: 'Ghép đôi', fill_blank: 'Điền khuyết',
};

export const questionGenInputSchema = z.object({
  subject: z.string().trim().min(2).max(80),
  grade: z.number().int().min(1).max(12),
  topic: z.string().trim().min(2).max(300),
  /** Phân bổ số câu theo dạng × mức độ. */
  distribution: z
    .array(z.object({ type: z.enum(QUESTION_TYPES), level: z.enum(QUESTION_LEVELS), count: z.number().int().min(1).max(20) }))
    .min(1)
    .max(24)
    .refine((d) => d.reduce((s, x) => s + x.count, 0) <= 40, 'Tối đa 40 câu mỗi lần sinh'),
  requirements: z.string().trim().max(2000).optional(),
  sourceText: z.string().max(60_000).optional(),
  verify: z.boolean().default(true),
});
export type QuestionGenInput = z.infer<typeof questionGenInputSchema>;

const base = {
  level: z.enum(QUESTION_LEVELS),
  stem: z.string().min(1),
  explanation: z.string().default(''),
  points: z.number().min(0).max(100).optional(),
};
export const questionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mcq'), ...base, options: z.array(z.string().min(1)).min(2).max(6), answerIndex: z.number().int().min(0) }),
  z.object({ type: z.literal('true_false'), ...base, statements: z.array(z.object({ text: z.string().min(1), correct: z.boolean() })).min(1).max(6) }),
  z.object({ type: z.literal('short_answer'), ...base, answer: z.string().min(1) }),
  z.object({ type: z.literal('essay'), ...base, rubric: z.array(z.object({ criterion: z.string(), points: z.number().min(0) })).min(1), sampleAnswer: z.string().min(1) }),
  z.object({ type: z.literal('matching'), ...base, pairs: z.array(z.object({ left: z.string().min(1), right: z.string().min(1) })).min(2).max(10) }),
  z.object({ type: z.literal('fill_blank'), ...base, answers: z.array(z.string().min(1)).min(1) }),
]);
export type Question = z.infer<typeof questionSchema>;
export const questionListSchema = z.object({ questions: z.array(questionSchema).min(1) });

export interface QuestionIssue {
  index: number;
  severity: 'error' | 'warning';
  message: string;
}

const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** Kiểm tra nhất quán tất định (không cần AI): cấu trúc đáp án, trùng lặp, chỗ trống, LaTeX cân bằng. */
export function checkQuestions(qs: Question[]): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  const stems = new Map<string, number>();
  qs.forEach((q, i) => {
    const add = (severity: QuestionIssue['severity'], message: string) => issues.push({ index: i, severity, message });
    const key = norm(q.stem);
    if (stems.has(key)) add('warning', `Trùng nội dung với câu ${stems.get(key)! + 1}`);
    else stems.set(key, i);
    const texts = [q.stem, q.explanation];
    switch (q.type) {
      case 'mcq': {
        if (q.answerIndex >= q.options.length) add('error', `Chỉ số đáp án ${q.answerIndex} vượt quá số phương án (${q.options.length})`);
        const opts = q.options.map(norm);
        if (new Set(opts).size !== opts.length) add('error', 'Có phương án trùng nhau');
        if (q.options.length !== 4) add('warning', `Có ${q.options.length} phương án (thường dùng 4)`);
        if (opts.some((o) => /^(tất cả|cả [a-d]|không có)/.test(o))) add('warning', 'Có phương án dạng "tất cả/không có đáp án nào" — cần xem lại');
        texts.push(...q.options);
        break;
      }
      case 'true_false':
        if (q.statements.length !== 4) add('warning', `Có ${q.statements.length} ý (định dạng 2025 dùng 4 ý a–d)`);
        texts.push(...q.statements.map((s) => s.text));
        break;
      case 'fill_blank': {
        const blanks = (q.stem.match(/_{3,}|\[\.\.\.\]|\(\.\.\.\)/g) ?? []).length;
        if (blanks === 0) add('error', 'Câu điền khuyết không có chỗ trống (___ hoặc [...])');
        else if (blanks !== q.answers.length) add('error', `Số chỗ trống (${blanks}) khác số đáp án (${q.answers.length})`);
        break;
      }
      case 'matching': {
        const l = q.pairs.map((p) => norm(p.left));
        const r = q.pairs.map((p) => norm(p.right));
        if (new Set(l).size !== l.length || new Set(r).size !== r.length) add('error', 'Cột ghép đôi có mục trùng nhau');
        break;
      }
      case 'essay': {
        const total = q.rubric.reduce((s, x) => s + x.points, 0);
        if (q.points !== undefined && Math.abs(total - q.points) > 1e-9) add('error', `Tổng điểm thang chấm (${total}) khác điểm câu (${q.points})`);
        break;
      }
      case 'short_answer':
        break;
    }
    for (const t of texts) {
      if (!t) continue;
      if ((t.match(/\$/g) ?? []).length % 2 !== 0) add('error', 'Công thức LaTeX thiếu dấu $ đóng/mở');
      let depth = 0;
      for (const ch of t.replace(/\\[{}]/g, '')) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        if (depth < 0) break;
      }
      if (depth !== 0) add('error', 'Công thức LaTeX có ngoặc nhọn không cân bằng');
    }
  });
  return issues;
}

export const QUESTION_SYSTEM = `Bạn là chuyên gia ra đề kiểm tra theo Chương trình GDPT 2018 của Việt Nam.
Quy tắc bắt buộc:
- Tiếng Việt chuẩn; công thức viết LaTeX trong $...$ (cân bằng dấu $ và ngoặc {}).
- Mỗi câu phải có đúng một cách hiểu, đáp án CHÍNH XÁC, lời giải ("explanation") trình bày từng bước và dẫn đến đúng đáp án đã chọn.
- Trắc nghiệm: đúng 4 phương án, không trùng, phương án nhiễu hợp lý; "answerIndex" là chỉ số (0–3) của phương án đúng.
- Đúng/Sai: 4 ý (a–d), mỗi ý có "correct" true/false.
- Điền khuyết: dùng ___ cho mỗi chỗ trống, số phần tử "answers" bằng số chỗ trống.
- Tự luận: có "rubric" (tiêu chí + điểm) và "sampleAnswer".
- Không bịa số liệu thực tế; nếu cần giả thiết thì nêu rõ trong đề.
- Chỉ trả về MỘT đối tượng JSON {"questions": [...]}.`;

export function questionPrompt(i: QuestionGenInput): string {
  const dist = i.distribution.map((d) => `  - ${d.count} câu ${TYPE_LABELS[d.type]} (type="${d.type}"), mức ${LEVEL_LABELS[d.level]} (level="${d.level}")`).join('\n');
  return `Môn ${i.subject}, lớp ${i.grade}, nội dung: ${i.topic}.
Số câu cần tạo:
${dist}
${i.requirements ? `Yêu cầu thêm: ${i.requirements}\n` : ''}${i.sourceText ? `Tài liệu nguồn (bám sát):\n"""\n${i.sourceText}\n"""\n` : ''}
Định dạng từng phần tử trong "questions":
- mcq: {"type":"mcq","level","stem","options":[4 chuỗi],"answerIndex":number,"explanation"}
- true_false: {"type":"true_false","level","stem","statements":[{"text","correct":boolean}],"explanation"}
- short_answer: {"type":"short_answer","level","stem","answer","explanation"}
- essay: {"type":"essay","level","stem","points":number,"rubric":[{"criterion","points"}],"sampleAnswer","explanation"}
- matching: {"type":"matching","level","stem","pairs":[{"left","right"}],"explanation"}
- fill_blank: {"type":"fill_blank","level","stem (có ___)","answers":[...],"explanation"}`;
}

/** Bước kiểm chứng bằng AI: giải độc lập từng câu và so khớp đáp án (không xem đáp án gốc). */
export const VERIFY_SYSTEM = `Bạn là giáo viên chấm đề cẩn thận. Hãy TỰ GIẢI từng câu hỏi được cho (không có đáp án), rồi trả về JSON
{"results":[{"index":number,"answer":<đáp án của bạn theo đúng định dạng>,"confident":boolean,"note":string}]}.
Định dạng "answer": mcq → chỉ số phương án (0-based); true_false → mảng boolean; short_answer/fill_blank → chuỗi hoặc mảng chuỗi; essay/matching → null.
Nếu đề sai, mơ hồ hoặc có nhiều đáp án đúng, đặt confident=false và giải thích trong "note".`;

export function verifyPrompt(qs: Question[]): string {
  const stripped = qs.map((q, index) => {
    switch (q.type) {
      case 'mcq':
        return { index, type: q.type, stem: q.stem, options: q.options };
      case 'true_false':
        return { index, type: q.type, stem: q.stem, statements: q.statements.map((s) => s.text) };
      case 'matching':
        return { index, type: q.type, stem: q.stem };
      default:
        return { index, type: q.type, stem: q.stem };
    }
  });
  return JSON.stringify({ questions: stripped });
}

export const verifyResultSchema = z.object({
  results: z.array(z.object({ index: z.number().int(), answer: z.unknown().optional(), confident: z.boolean().default(true), note: z.string().default('') })),
});

/** So khớp đáp án AI kiểm chứng với đáp án gốc → danh sách cảnh báo. */
export function compareVerification(qs: Question[], v: z.infer<typeof verifyResultSchema>): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  for (const r of v.results) {
    const q = qs[r.index];
    if (!q) continue;
    if (!r.confident) issues.push({ index: r.index, severity: 'warning', message: `Kiểm chứng AI: đề có thể mơ hồ/sai — ${r.note || 'không rõ lý do'}` });
    if (q.type === 'mcq' && typeof r.answer === 'number' && r.answer !== q.answerIndex)
      issues.push({ index: r.index, severity: 'error', message: `Kiểm chứng AI chọn phương án ${String.fromCharCode(65 + r.answer)} nhưng đáp án là ${String.fromCharCode(65 + q.answerIndex)}${r.note ? ` (${r.note})` : ''}` });
    if (q.type === 'true_false' && Array.isArray(r.answer)) {
      const diff = q.statements.map((s, k) => (r.answer as unknown[])[k] !== undefined && (r.answer as unknown[])[k] !== s.correct ? String.fromCharCode(97 + k) : null).filter(Boolean);
      if (diff.length) issues.push({ index: r.index, severity: 'error', message: `Kiểm chứng AI khác đáp án ở ý ${diff.join(', ')}` });
    }
    if (q.type === 'short_answer' && typeof r.answer === 'string' && norm(r.answer) !== norm(q.answer))
      issues.push({ index: r.index, severity: 'warning', message: `Kiểm chứng AI ra "${r.answer}" khác đáp án "${q.answer}" — cần giáo viên xem lại` });
  }
  return issues;
}
