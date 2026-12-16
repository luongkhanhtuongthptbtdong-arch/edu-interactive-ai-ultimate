import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  answerKeyDocModel,
  buildExam,
  examDocModel,
  examSpecSchema,
  lessonPlanDocModel,
  pdfFooterTemplate,
  planExam,
  toDocx,
  toHtml,
  type BankItem,
  type DocModel,
  type ExamPlan,
} from '@edu/document-export';
import { z } from 'zod';
import type { ContentStore } from './content-store.js';

export const EXPORT_FORMATS = ['docx', 'pdf', 'html'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** In HTML → PDF; trong ứng dụng là cửa sổ Chromium ẩn của Electron (xem main.ts). Không có chân trang → không in đầu/chân trang. */
export type PdfPrinter = (html: string, footerTemplate?: string) => Promise<Uint8Array>;

export const examRequestSchema = z.object({
  /** Nguồn câu hỏi: môn + lớp trong ngân hàng cục bộ. */
  subject: z.string().trim().min(1).max(80),
  grade: z.number().int().min(1).max(12),
  spec: examSpecSchema,
});
export const examExportSchema = examRequestSchema.extend({
  formats: z.array(z.enum(['docx', 'pdf'])).min(1).max(2),
});

/** Tên tệp an toàn trên Windows (bỏ ký tự cấm, tên thiết bị dành riêng, dấu chấm/cách cuối). */
export function safeFileName(name: string, fallback = 'tai-lieu'): string {
  let s = name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- loại ký tự điều khiển khỏi tên tệp
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) s = `_${s}`;
  return s || fallback;
}

/** Thư mục con chưa tồn tại: "Tên", "Tên (2)", ... — không ghi đè kết quả cũ. */
export function uniqueDir(parent: string, name: string): string {
  let dir = join(parent, name);
  for (let i = 2; existsSync(dir); i++) dir = join(parent, `${name} (${i})`);
  return dir;
}

export interface PlanSummary {
  shortages: ExamPlan['shortages'];
  issues: ExamPlan['issues'];
  totalPoints: number;
  questionCount: number;
  bankSize: number;
}

export class ExportService {
  private css: string | null = null;

  constructor(
    private store: ContentStore,
    private assetsDir: string,
    private printPdf: PdfPrinter,
  ) {}

  /** CSS KaTeX tự chứa phông (sinh lúc build: scripts/prepare-export.mjs). */
  katexCss(): string {
    if (this.css === null) {
      const f = join(this.assetsDir, 'katex-inline.css');
      if (!existsSync(f)) throw new Error('Thiếu tài nguyên hiển thị công thức (katex-inline.css). Hãy chạy lại bước build của ứng dụng.');
      this.css = readFileSync(f, 'utf8');
    }
    return this.css;
  }

  async render(doc: DocModel, format: ExportFormat): Promise<{ data: Uint8Array; warnings: string[] }> {
    if (format === 'docx') return toDocx(doc);
    const h = toHtml(doc, { katexCss: this.katexCss(), mode: format === 'html' ? 'screen' : 'print' });
    if (format === 'html') return { data: new TextEncoder().encode(h.html), warnings: h.warnings };
    return { data: await this.printPdf(h.html, pdfFooterTemplate(doc)), warnings: h.warnings };
  }

  private bank(subject: string, grade: number): BankItem[] {
    return this.store.listQuestions({ subject, grade }).map((q) => ({ id: q.id, chapter: q.chapter, question: q.question }));
  }

  /** Kiểm tra ma trận với ngân hàng: thiếu câu, lỗi nhất quán, tổng điểm — chưa ghi tệp. */
  planExam(input: unknown): PlanSummary {
    const r = examRequestSchema.parse(input);
    const bank = this.bank(r.subject, r.grade);
    const plan = planExam(bank, r.spec);
    return {
      shortages: plan.shortages,
      issues: plan.issues,
      totalPoints: plan.totalPoints,
      questionCount: plan.parts.reduce((s, p) => s + p.items.length, 0),
      bankSize: bank.length,
    };
  }

  /** Tạo các mã đề + đáp án, ghi vào một thư mục con mới trong `parentDir`. */
  async exportExam(input: unknown, parentDir: string): Promise<{ dir: string; files: string[]; warnings: string[] }> {
    const r = examExportSchema.parse(input);
    const plan = planExam(this.bank(r.subject, r.grade), r.spec);
    const exam = buildExam(plan); // ném lỗi nếu thiếu câu hoặc có câu lỗi
    const base = safeFileName(`${exam.spec.examName} - ${exam.spec.subject} ${exam.spec.grade}`, 'de-kiem-tra');
    const dir = uniqueDir(parentDir, base);
    await mkdir(dir, { recursive: true });
    const files: string[] = [];
    const warnings = new Set<string>();
    const docs: [string, DocModel][] = [
      ...exam.versions.map((v): [string, DocModel] => [`Ma de ${v.code}`, examDocModel(exam, v)]),
      ['Dap an va huong dan cham', answerKeyDocModel(exam)],
    ];
    for (const [name, doc] of docs)
      for (const fmt of r.formats) {
        const out = await this.render(doc, fmt);
        out.warnings.forEach((w) => warnings.add(w));
        const f = join(dir, `${name}.${fmt}`);
        await writeFile(f, out.data);
        files.push(f);
      }
    return { dir, files, warnings: [...warnings] };
  }

  lessonDoc(id: string): { doc: DocModel; title: string } {
    const l = this.store.getLesson(id);
    if (!l) throw new Error('Không tìm thấy giáo án.');
    return { doc: lessonPlanDocModel(l.content, { subject: l.subject, grade: l.grade, topic: l.topic }), title: l.title };
  }
}

/** Ghi HTML ra tệp tạm, trả về đường dẫn và hàm dọn dẹp (dùng cho cửa sổ in PDF). */
export async function tempHtml(dir: string, html: string): Promise<{ path: string; cleanup: () => Promise<void> }> {
  const path = join(dir, `edu-print-${randomUUID()}.html`);
  await writeFile(path, html, 'utf8');
  return { path, cleanup: () => unlink(path).catch(() => undefined) };
}
