import { z } from 'zod';

export const SUBJECTS = [
  'Toán', 'Vật lí', 'Hóa học', 'Sinh học', 'Ngữ văn', 'Lịch sử', 'Địa lí', 'Tiếng Anh', 'Tin học', 'Công nghệ',
  'Giáo dục kinh tế và pháp luật', 'Giáo dục công dân', 'Khoa học tự nhiên', 'Lịch sử và Địa lí', 'Hoạt động trải nghiệm', 'Âm nhạc', 'Mĩ thuật', 'Giáo dục thể chất',
] as const;

export const lessonPlanInputSchema = z.object({
  subject: z.string().trim().min(2).max(80),
  grade: z.number().int().min(1).max(12),
  topic: z.string().trim().min(2).max(300),
  periods: z.number().int().min(1).max(10).default(1),
  textbook: z.string().trim().max(120).optional(),
  requirements: z.string().trim().max(3000).optional(),
  /** Văn bản trích từ tài liệu giáo viên tải lên (đã giới hạn độ dài). */
  sourceText: z.string().max(60_000).optional(),
});
export type LessonPlanInput = z.infer<typeof lessonPlanInputSchema>;

const activitySchema = z.object({
  name: z.string(),
  objective: z.string(),
  content: z.string(),
  product: z.string(),
  organization: z.array(z.object({ step: z.string(), teacher: z.string(), students: z.string() })).min(1),
  durationMinutes: z.number().int().min(1).max(300).optional(),
});

export const lessonPlanSchema = z.object({
  title: z.string(),
  objectives: z.object({
    knowledge: z.array(z.string()).min(1),
    competencies: z.array(z.string()).min(1),
    qualities: z.array(z.string()).min(1),
  }),
  materials: z.object({ teacher: z.array(z.string()), students: z.array(z.string()) }),
  activities: z.object({
    warmUp: activitySchema,
    knowledge: z.array(activitySchema).min(1),
    practice: activitySchema,
    application: activitySchema,
  }),
  worksheet: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
  differentiatedExercises: z
    .array(z.object({ level: z.enum(['co_ban', 'kha', 'nang_cao']), task: z.string(), answer: z.string() }))
    .default([]),
  assessment: z.array(z.object({ criterion: z.string(), method: z.string(), tool: z.string() })).default([]),
  /** Câu hỏi tương tác/lời dẫn dùng trong tiết học. */
  interactiveQuestions: z.array(z.object({ moment: z.string(), question: z.string(), expected: z.string() })).default([]),
  assumptions: z.array(z.string()).default([]),
});
export type LessonPlan = z.infer<typeof lessonPlanSchema>;

export const LESSON_PLAN_SYSTEM = `Bạn là chuyên gia sư phạm Việt Nam, soạn kế hoạch bài dạy (giáo án) theo Chương trình GDPT 2018 và cấu trúc phụ lục IV Công văn 5512/BGDĐT-GDTrH.
Quy tắc bắt buộc:
- Viết tiếng Việt chuẩn, chính xác về chuyên môn; công thức Toán/Khoa học viết bằng LaTeX đặt trong $...$.
- Mỗi hoạt động gồm: mục tiêu, nội dung, sản phẩm, tổ chức thực hiện (chuyển giao nhiệm vụ → thực hiện → báo cáo, thảo luận → kết luận, nhận định).
- Không bịa đặt số liệu, sự kiện, trích dẫn hay tên tài liệu. Nếu thiếu thông tin, ghi giả thiết vào mảng "assumptions".
- Đáp án phiếu học tập và bài tập phải đúng và nhất quán với đề.
- Chỉ trả về MỘT đối tượng JSON đúng cấu trúc yêu cầu, không kèm giải thích.`;

export function lessonPlanPrompt(i: LessonPlanInput): string {
  return `Soạn kế hoạch bài dạy:
- Môn: ${i.subject}; Lớp: ${i.grade}; Bài/chủ đề: ${i.topic}; Số tiết: ${i.periods}${i.textbook ? `; Bộ sách: ${i.textbook}` : ''}
${i.requirements ? `- Yêu cầu thêm của giáo viên: ${i.requirements}\n` : ''}${
    i.sourceText
      ? `- Tài liệu nguồn do giáo viên cung cấp (ưu tiên bám sát, không mâu thuẫn):\n"""\n${i.sourceText}\n"""\n`
      : ''
  }
Cấu trúc JSON:
{
 "title": string,
 "objectives": {"knowledge": string[], "competencies": string[], "qualities": string[]},
 "materials": {"teacher": string[], "students": string[]},
 "activities": {
   "warmUp": Activity, "knowledge": Activity[], "practice": Activity, "application": Activity
 },
 "worksheet": [{"question": string, "answer": string}],
 "differentiatedExercises": [{"level": "co_ban"|"kha"|"nang_cao", "task": string, "answer": string}],
 "assessment": [{"criterion": string, "method": string, "tool": string}],
 "interactiveQuestions": [{"moment": string, "question": string, "expected": string}],
 "assumptions": string[]
}
Activity = {"name": string, "objective": string, "content": string, "product": string, "durationMinutes": number,
 "organization": [{"step": string, "teacher": string, "students": string}]}
Tổng thời lượng các hoạt động ≈ ${i.periods * 45} phút.`;
}
