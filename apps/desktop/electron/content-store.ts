import { randomUUID } from 'node:crypto';
import { questionSchema, lessonPlanSchema, type Question } from '@edu/ai-engine';
import { z } from 'zod';
import type { LocalDb } from './local-db.js';

const now = () => new Date().toISOString();

export const lessonSaveSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(300),
  subject: z.string().trim().min(1).max(80),
  grade: z.number().int().min(1).max(12),
  topic: z.string().trim().min(1).max(300),
  content: lessonPlanSchema,
  source: z.string().max(300).optional(),
});

export const questionSaveSchema = z.object({
  id: z.string().uuid().optional(),
  subject: z.string().trim().min(1).max(80),
  grade: z.number().int().min(1).max(12),
  chapter: z.string().trim().max(200).default(''),
  lesson: z.string().trim().max(200).default(''),
  tags: z.string().trim().max(500).default(''),
  source: z.enum(['manual', 'ai', 'import', 'photo']).default('manual'),
  question: questionSchema,
});
export type QuestionSave = z.infer<typeof questionSaveSchema>;

export const questionFilterSchema = z.object({
  subject: z.string().max(80).optional(),
  grade: z.number().int().min(1).max(12).optional(),
  chapter: z.string().max(200).optional(),
  level: z.string().max(20).optional(),
  type: z.string().max(20).optional(),
  q: z.string().max(200).optional(),
});

interface QuestionRow { id: string; subject: string; grade: number; chapter: string; lesson: string; type: string; level: string; stem: string; data: string; tags: string; source: string; created_at: string; updated_at: string }

const toQuestion = (r: QuestionRow) => ({
  id: r.id, subject: r.subject, grade: r.grade, chapter: r.chapter, lesson: r.lesson, tags: r.tags, source: r.source,
  createdAt: r.created_at, updatedAt: r.updated_at, question: JSON.parse(r.data) as Question,
});

/** Kho nội dung cục bộ: giáo án và ngân hàng câu hỏi (SQLite). */
export class ContentStore {
  constructor(private db: LocalDb) {}

  listLessons() {
    return this.db.all<{ id: string; title: string; subject: string; grade: number; topic: string; updated_at: string }>(
      'SELECT id, title, subject, grade, topic, updated_at FROM lesson_plans ORDER BY updated_at DESC',
    );
  }
  getLesson(id: string) {
    const r = this.db.all<{ id: string; title: string; subject: string; grade: number; topic: string; content: string; source: string | null; updated_at: string }>(
      'SELECT * FROM lesson_plans WHERE id = ?',
      [id],
    )[0];
    return r ? { ...r, content: JSON.parse(r.content) } : null;
  }
  saveLesson(input: unknown) {
    const l = lessonSaveSchema.parse(input);
    const id = l.id ?? randomUUID();
    const t = now();
    this.db.tx((run) =>
      run(
        `INSERT INTO lesson_plans (id, title, subject, grade, topic, content, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET title=excluded.title, subject=excluded.subject, grade=excluded.grade, topic=excluded.topic,
           content=excluded.content, source=excluded.source, updated_at=excluded.updated_at`,
        [id, l.title, l.subject, l.grade, l.topic, JSON.stringify(l.content), l.source ?? null, t, t],
      ),
    );
    return id;
  }
  deleteLesson(id: string) {
    this.db.tx((run) => run('DELETE FROM lesson_plans WHERE id = ?', [id]));
  }

  listQuestions(filter: unknown) {
    const f = questionFilterSchema.parse(filter ?? {});
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (f.subject) {
      where.push('subject = ?');
      params.push(f.subject);
    }
    if (f.grade) {
      where.push('grade = ?');
      params.push(f.grade);
    }
    if (f.chapter) {
      where.push('chapter = ?');
      params.push(f.chapter);
    }
    if (f.level) {
      where.push('level = ?');
      params.push(f.level);
    }
    if (f.type) {
      where.push('type = ?');
      params.push(f.type);
    }
    if (f.q) {
      where.push('(stem LIKE ? OR tags LIKE ? OR lesson LIKE ?)');
      params.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`);
    }
    const rows = this.db.all<QuestionRow>(`SELECT * FROM questions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY updated_at DESC LIMIT 2000`, params);
    return rows.map(toQuestion);
  }
  /** Lấy câu theo danh sách id, giữ đúng thứ tự yêu cầu; báo lỗi nếu có câu đã bị xóa. */
  getQuestions(ids: unknown) {
    const list = z.array(z.string().min(1).max(64)).min(1).max(100).parse(ids);
    const rows = this.db.all<QuestionRow>(`SELECT * FROM questions WHERE id IN (${list.map(() => '?').join(',')})`, list);
    const byId = new Map(rows.map((r) => [r.id, toQuestion(r)]));
    const missing = list.filter((id) => !byId.has(id)).length;
    if (missing) throw new Error(`${missing} câu hỏi đã chọn không còn trong ngân hàng.`);
    return list.map((id) => byId.get(id)!);
  }
  facets() {
    return {
      subjects: this.db.all<{ subject: string; n: number }>('SELECT subject, count(*) n FROM questions GROUP BY subject ORDER BY subject'),
      chapters: this.db.all<{ subject: string; grade: number; chapter: string }>("SELECT DISTINCT subject, grade, chapter FROM questions WHERE chapter <> '' ORDER BY chapter"),
      total: this.db.all<{ n: number }>('SELECT count(*) n FROM questions')[0]?.n ?? 0,
    };
  }
  /** Số câu theo dạng × chương × mức độ cho một môn/lớp (để lập ma trận đề). */
  questionStats(subject: unknown, grade: unknown) {
    const f = z.object({ subject: z.string().trim().min(1).max(80), grade: z.number().int().min(1).max(12) }).parse({ subject, grade });
    return this.db.all<{ type: string; chapter: string; level: string; n: number }>(
      'SELECT type, chapter, level, count(*) n FROM questions WHERE subject = ? AND grade = ? GROUP BY type, chapter, level ORDER BY chapter, type, level',
      [f.subject, f.grade],
    );
  }
  saveQuestions(items: unknown) {
    const list = z.array(questionSaveSchema).max(2000).parse(items);
    const t = now();
    const ids: string[] = [];
    this.db.tx((run) => {
      for (const q of list) {
        const id = q.id ?? randomUUID();
        ids.push(id);
        run(
          `INSERT INTO questions (id, subject, grade, chapter, lesson, type, level, stem, data, tags, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET subject=excluded.subject, grade=excluded.grade, chapter=excluded.chapter, lesson=excluded.lesson,
             type=excluded.type, level=excluded.level, stem=excluded.stem, data=excluded.data, tags=excluded.tags, updated_at=excluded.updated_at`,
          [id, q.subject, q.grade, q.chapter, q.lesson, q.question.type, q.question.level, q.question.stem, JSON.stringify(q.question), q.tags, q.source, t, t],
        );
      }
    });
    return ids;
  }
  deleteQuestions(ids: unknown) {
    const list = z.array(z.string().uuid()).max(2000).parse(ids);
    this.db.tx((run) => {
      for (const id of list) run('DELETE FROM questions WHERE id = ?', [id]);
    });
  }

  /** Định dạng trao đổi ngân hàng câu hỏi (JSON có phiên bản). */
  exportQuestions(filter: unknown) {
    return { format: 'edu-interactive.question-bank', version: 1, exportedAt: now(), items: this.listQuestions(filter).map(({ id: _id, createdAt: _c, updatedAt: _u, ...rest }) => rest) };
  }
  importQuestions(data: unknown) {
    const parsed = z.object({ format: z.literal('edu-interactive.question-bank'), version: z.literal(1), items: z.array(z.unknown()).max(5000) }).parse(data);
    const ok: QuestionSave[] = [];
    const errors: { index: number; message: string }[] = [];
    parsed.items.forEach((it, index) => {
      const r = questionSaveSchema.safeParse({ ...(it as object), id: undefined, source: 'import' });
      if (r.success) ok.push(r.data);
      else errors.push({ index, message: r.error.issues[0]?.message ?? 'không hợp lệ' });
    });
    const ids = ok.length ? this.saveQuestions(ok) : [];
    return { imported: ids.length, errors };
  }
}
