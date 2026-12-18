import type { LessonPlan } from '@edu/ai-engine';
import { b, cell, h, paragraphs, rich, t, type Block, type Cell, type DocModel } from './model.js';

/** Kế hoạch bài dạy → tài liệu (cấu trúc phụ lục IV CV 5512: Mục tiêu, Thiết bị, Tiến trình 4 hoạt động). */

type Activity = LessonPlan['activities']['warmUp'];
const LEVEL: Record<string, string> = { co_ban: 'Cơ bản', kha: 'Khá', nang_cao: 'Nâng cao' };

export interface LessonMeta {
  subject: string;
  grade: number;
  topic: string;
  periods?: number;
  teacher?: string;
  school?: string;
}

const rc = (text: string): Cell => ({ blocks: paragraphs(text).length ? paragraphs(text) : [] });
const head = (labels: string[]): Cell[] => labels.map((l) => cell([{ type: 'paragraph', runs: [b(l)], align: 'center' }], 'D9E2F3'));
const bullets = (items: string[]): Block[] => (items.length ? [{ type: 'list', ordered: false, items: items.map((x) => rich(x)) }] : [{ type: 'paragraph', runs: [t('(không có)', { italic: true })] }]);

function activity(a: Activity, label: string): Block[] {
  return [
    { type: 'heading', level: 3, runs: [t(`${label}: `), ...rich(a.name), ...(a.durationMinutes ? [t(` (${a.durationMinutes} phút)`)] : [])] },
    { type: 'paragraph', runs: [b('a) Mục tiêu: '), ...rich(a.objective)], align: 'both' },
    { type: 'paragraph', runs: [b('b) Nội dung: '), ...rich(a.content)], align: 'both' },
    { type: 'paragraph', runs: [b('c) Sản phẩm: '), ...rich(a.product)], align: 'both' },
    { type: 'paragraph', runs: [b('d) Tổ chức thực hiện:')], keepNext: true },
    {
      type: 'table',
      headerRows: 1,
      widths: [22, 39, 39],
      rows: [head(['Bước', 'Hoạt động của giáo viên', 'Hoạt động của học sinh']), ...a.organization.map((o) => [cell([{ type: 'paragraph', runs: [b(o.step)] }]), rc(o.teacher), rc(o.students)])],
    },
  ];
}

export function lessonPlanDocModel(plan: LessonPlan, meta: LessonMeta): DocModel {
  const blocks: Block[] = [
    { type: 'title', runs: [t('KẾ HOẠCH BÀI DẠY')] },
    { type: 'paragraph', runs: [b('Bài: '), ...rich(plan.title)], align: 'center' },
    {
      type: 'paragraph',
      runs: [t(`Môn: ${meta.subject} – Lớp ${meta.grade}${meta.periods ? ` – Thời lượng: ${meta.periods} tiết` : ''}`)],
      align: 'center',
    },
  ];
  if (meta.teacher || meta.school)
    blocks.push({ type: 'paragraph', runs: [t([meta.teacher ? `Giáo viên: ${meta.teacher}` : '', meta.school ? `Trường: ${meta.school}` : ''].filter(Boolean).join(' – '), { italic: true })], align: 'center' });
  if (plan.assumptions.length)
    blocks.push({
      type: 'table',
      rows: [[{ shade: 'FFF2CC', blocks: [{ type: 'paragraph', runs: [b('Giả thiết AI đã dùng (giáo viên cần kiểm tra trước khi dạy):')] }, ...bullets(plan.assumptions)] }]],
    });
  blocks.push(
    h(1, 'I. MỤC TIÊU'),
    h(2, '1. Kiến thức'), ...bullets(plan.objectives.knowledge),
    h(2, '2. Năng lực'), ...bullets(plan.objectives.competencies),
    h(2, '3. Phẩm chất'), ...bullets(plan.objectives.qualities),
    h(1, 'II. THIẾT BỊ DẠY HỌC VÀ HỌC LIỆU'),
    h(2, '1. Giáo viên'), ...bullets(plan.materials.teacher),
    h(2, '2. Học sinh'), ...bullets(plan.materials.students),
    h(1, 'III. TIẾN TRÌNH DẠY HỌC'),
    ...activity(plan.activities.warmUp, 'Hoạt động 1 (Mở đầu)'),
    ...plan.activities.knowledge.flatMap((a, i) => activity(a, `Hoạt động 2.${i + 1} (Hình thành kiến thức mới)`)),
    ...activity(plan.activities.practice, 'Hoạt động 3 (Luyện tập)'),
    ...activity(plan.activities.application, 'Hoạt động 4 (Vận dụng)'),
  );
  if (plan.interactiveQuestions.length)
    blocks.push(h(1, 'IV. LỜI DẪN VÀ CÂU HỎI TƯƠNG TÁC'), {
      type: 'table',
      headerRows: 1,
      widths: [22, 39, 39],
      rows: [head(['Thời điểm', 'Câu hỏi', 'Kỳ vọng']), ...plan.interactiveQuestions.map((q) => [rc(q.moment), rc(q.question), rc(q.expected)])],
    });
  if (plan.worksheet.length)
    blocks.push(h(1, 'PHIẾU HỌC TẬP'), ...plan.worksheet.flatMap((w, i): Block[] => [{ type: 'paragraph', runs: [b(`Câu ${i + 1}. `), ...rich(w.question)], align: 'both' }]));
  if (plan.differentiatedExercises.length)
    blocks.push(h(1, 'BÀI TẬP PHÂN HÓA'), {
      type: 'table',
      headerRows: 1,
      widths: [14, 43, 43],
      rows: [head(['Mức', 'Nhiệm vụ', 'Đáp án / hướng dẫn']), ...plan.differentiatedExercises.map((d) => [rc(LEVEL[d.level] ?? d.level), rc(d.task), rc(d.answer)])],
    });
  if (plan.assessment.length)
    blocks.push(h(1, 'ĐÁNH GIÁ'), {
      type: 'table',
      headerRows: 1,
      widths: [40, 30, 30],
      rows: [head(['Tiêu chí', 'Phương pháp', 'Công cụ']), ...plan.assessment.map((a) => [rc(a.criterion), rc(a.method), rc(a.tool)])],
    });
  if (plan.worksheet.length)
    blocks.push(h(1, 'ĐÁP ÁN PHIẾU HỌC TẬP'), ...plan.worksheet.map((w, i): Block => ({ type: 'paragraph', runs: [b(`Câu ${i + 1}. `), ...rich(w.answer)], align: 'both' })));
  return { title: `Kế hoạch bài dạy – ${plan.title}`, subject: meta.subject, author: meta.teacher, blocks, pageNumbers: true };
}
