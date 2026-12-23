import { z } from 'zod';
import { liveItemSchema, isSurvey, ITEM_LABELS, SURVEY_TYPES, type LiveItem, type LiveItemType } from './activities.js';
import { QUESTION_TYPES, checkQuestions, type Question, type QuestionIssue } from './questions.js';

/**
 * AI soạn BÀI TRÌNH CHIẾU TƯƠNG TÁC (kiểu ClassPoint AI): slide nội dung xen kẽ hoạt động học sinh trả lời trên điện thoại
 * (đám mây từ khởi động, trắc nghiệm/đúng-sai kiểm tra hiểu bài, bình chọn tự đánh giá...).
 * Đáp án các câu hỏi được kiểm tra tất định (checkQuestions) và, nếu bật, AI giải độc lập để đối chiếu.
 */

export const DECK_ACTIVITY_TYPES = [...QUESTION_TYPES.filter((t) => t !== 'essay'), ...SURVEY_TYPES] as const;
export type DeckActivityType = (typeof DECK_ACTIVITY_TYPES)[number];

export const deckGenInputSchema = z.object({
  subject: z.string().trim().min(2).max(80),
  grade: z.number().int().min(1).max(12),
  topic: z.string().trim().min(2).max(300),
  textbook: z.string().trim().max(120).optional(),
  /** Tổng số slide mong muốn (gồm cả slide hoạt động). */
  slideCount: z.number().int().min(4).max(30).default(12),
  /** Các hoạt động tương tác cần có, theo thứ tự xuất hiện trong bài (trùng dạng được). */
  activities: z.array(z.enum(DECK_ACTIVITY_TYPES)).max(12).default(['word_cloud', 'mcq', 'true_false', 'mcq', 'poll']),
  requirements: z.string().trim().max(3000).optional(),
  /** Giáo án (JSON) hoặc văn bản tài liệu giáo viên cung cấp. */
  sourceText: z.string().max(60_000).optional(),
  verify: z.boolean().default(true),
});
export type DeckGenInput = z.infer<typeof deckGenInputSchema>;

const line = z.string().trim().min(1).max(400);
export const aiDeckSlideSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('title'), title: z.string().trim().min(1).max(200), subtitle: z.string().max(300).default(''), notes: z.string().max(4000).default('') }),
  z.object({ kind: z.literal('section'), title: z.string().trim().min(1).max(200), subtitle: z.string().max(300).default(''), notes: z.string().max(4000).default('') }),
  z.object({ kind: z.literal('content'), title: z.string().trim().min(1).max(200), bullets: z.array(line).min(1).max(8), notes: z.string().max(4000).default('') }),
  z.object({
    kind: z.literal('two_column'),
    title: z.string().trim().min(1).max(200),
    left: z.array(line).min(1).max(8),
    right: z.array(line).min(1).max(8),
    notes: z.string().max(4000).default(''),
  }),
  z.object({ kind: z.literal('activity'), title: z.string().trim().min(1).max(200), item: liveItemSchema }),
]);
export type AiDeckSlide = z.infer<typeof aiDeckSlideSchema>;
export const aiDeckSchema = z.object({ title: z.string().trim().min(1).max(200), slides: z.array(aiDeckSlideSchema).min(3).max(40) });
export type AiDeck = z.infer<typeof aiDeckSchema>;

export const DECK_SYSTEM = `Bạn là giáo viên giỏi và chuyên gia thiết kế bài giảng tương tác cho học sinh Việt Nam (Chương trình GDPT 2018).
Bạn soạn BÀI TRÌNH CHIẾU: slide nội dung ngắn gọn (mỗi gạch đầu dòng ≤ 20 từ, ≤ 6 dòng/slide), xen kẽ hoạt động để học sinh trả lời trên điện thoại.
Quy tắc bắt buộc:
- Tiếng Việt chuẩn, đúng chuyên môn; công thức viết LaTeX trong $...$ (ví dụ $y = ax^2 + bx + c$).
- Không bịa số liệu, sự kiện, trích dẫn, tên tài liệu. Nội dung phải khớp tài liệu nguồn nếu có.
- Mọi câu hỏi phải có ĐÚNG MỘT đáp án đúng, đáp án phải đúng và nhất quán với đề; giải thích ngắn trong "explanation".
- Phương án nhiễu hợp lý, không trùng nhau, không dùng "Tất cả đều đúng".
- Lời dẫn/gợi ý cho giáo viên đặt trong "notes" (học sinh không thấy).
- Chỉ trả về MỘT đối tượng JSON đúng cấu trúc, không kèm giải thích.`;

const ACTIVITY_SHAPES: Record<LiveItemType, string> = {
  mcq: '{"type":"mcq","level":L,"stem":string,"options":[4 chuỗi],"answerIndex":số 0-3,"explanation":string}',
  true_false: '{"type":"true_false","level":L,"stem":string,"statements":[{"text":string,"correct":boolean} ×4],"explanation":string}',
  short_answer: '{"type":"short_answer","level":L,"stem":string,"answer":string (ngắn, một đáp án),"explanation":string}',
  fill_blank: '{"type":"fill_blank","level":L,"stem":string có chỗ trống "___","answers":[string cho từng chỗ trống],"explanation":string}',
  matching: '{"type":"matching","level":L,"stem":string,"pairs":[{"left":string,"right":string} ×3-5],"explanation":string}',
  essay: '{"type":"essay","level":L,"stem":string,"rubric":[{"criterion":string,"points":number}],"sampleAnswer":string}',
  poll: '{"type":"poll","stem":string,"options":[2-5 chuỗi]}  (bình chọn ý kiến/tự đánh giá, KHÔNG có đáp án)',
  word_cloud: '{"type":"word_cloud","stem":string,"maxWords":1|2}  (học sinh gửi từ khóa ngắn)',
  open_text: '{"type":"open_text","stem":string}  (trả lời tự do, không chấm điểm)',
};

export function deckPrompt(i: DeckGenInput): string {
  const types = [...new Set(i.activities)];
  return `Soạn bài trình chiếu tương tác:
- Môn: ${i.subject}; Lớp: ${i.grade}; Bài/chủ đề: ${i.topic}${i.textbook ? `; Bộ sách: ${i.textbook}` : ''}
- Khoảng ${i.slideCount} slide (tính cả slide hoạt động).
- Hoạt động tương tác theo thứ tự: ${i.activities.length ? i.activities.map((t) => ITEM_LABELS[t]).join(' → ') : 'không có'}. Đặt mỗi hoạt động ngay sau phần nội dung liên quan; hoạt động khởi động (nếu là đám mây từ/bình chọn) đặt sau slide tiêu đề.
${i.requirements ? `- Yêu cầu thêm của giáo viên: ${i.requirements}\n` : ''}${
    i.sourceText ? `- Tài liệu nguồn / giáo án do giáo viên cung cấp (bám sát, không mâu thuẫn):\n"""\n${i.sourceText}\n"""\n` : ''
  }
Cấu trúc JSON:
{"title": string, "slides": [Slide]}
Slide là một trong:
{"kind":"title","title":string,"subtitle":string,"notes":string}   (slide đầu tiên)
{"kind":"section","title":string,"subtitle":string,"notes":string}
{"kind":"content","title":string,"bullets":[string],"notes":string}
{"kind":"two_column","title":string,"left":[string],"right":[string],"notes":string}
{"kind":"activity","title":string,"item":Item}
Item theo dạng (L là "nhan_biet"|"thong_hieu"|"van_dung"|"van_dung_cao"):
${types.map((t) => `- ${ACTIVITY_SHAPES[t]}`).join('\n')}
Slide cuối: tóm tắt/ghi nhớ.`;
}

export interface DeckIssue {
  /** Số thứ tự slide (bắt đầu từ 1). */
  slide: number;
  severity: 'error' | 'warning';
  message: string;
}

/** Các câu hỏi có đáp án trong bài (kèm vị trí slide) — dùng để kiểm tra và kiểm chứng. */
export function deckQuestions(d: AiDeck): { slide: number; q: Question }[] {
  return d.slides.flatMap((s, i) => (s.kind === 'activity' && !isSurvey(s.item) ? [{ slide: i + 1, q: s.item as Question }] : []));
}

/** Kiểm tra tất định: đáp án hợp lệ (checkQuestions), khảo sát đủ phương án, số hoạt động so với yêu cầu. */
export function checkDeck(d: AiDeck, wanted: readonly DeckActivityType[] = []): DeckIssue[] {
  const qs = deckQuestions(d);
  const issues: DeckIssue[] = checkQuestions(qs.map((x) => x.q)).map((x: QuestionIssue) => ({ slide: qs[x.index]!.slide, severity: x.severity, message: x.message }));
  d.slides.forEach((s, i) => {
    if (s.kind !== 'activity') return;
    const it: LiveItem = s.item;
    if (it.type === 'poll' && new Set(it.options.map((o) => o.trim().toLowerCase())).size !== it.options.length)
      issues.push({ slide: i + 1, severity: 'warning', message: 'Bình chọn có phương án trùng nhau' });
  });
  const got = d.slides.filter((s) => s.kind === 'activity').length;
  if (wanted.length && got < wanted.length) issues.push({ slide: 0, severity: 'warning', message: `AI chỉ tạo ${got}/${wanted.length} hoạt động yêu cầu` });
  if (d.slides[0]?.kind !== 'title') issues.push({ slide: 1, severity: 'warning', message: 'Slide đầu không phải trang tiêu đề' });
  return issues;
}
