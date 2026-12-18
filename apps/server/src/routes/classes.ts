import { randomInt } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { withTransaction, type Db, type DbClient } from '@edu/database';
import { ah, badRequest, notFound, parse } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import type { AppContext } from '../lib/context.js';
import { requireAuth } from '../middleware/auth.js';
import { requireActiveLicense } from '../middleware/license.js';

/** Bảng chữ không gây nhầm lẫn (bỏ 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newStudentCode(len = 6): string {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

const nameText = (max: number) => z.string().trim().min(1, 'Không được để trống').max(max).regex(/^[^<>]*$/, 'Không được chứa ký tự < >');
const classInput = z.object({
  name: nameText(80),
  grade: z.number().int().min(1).max(12).nullable().optional(),
  subject: z.string().trim().max(80).nullable().optional(),
  schoolYear: z.string().trim().max(20).regex(/^[\d\s–-]*$/, 'Năm học dạng 2025-2026').nullable().optional(),
});
const classPatch = classInput.partial().extend({ archived: z.boolean().optional() });
const studentInput = z.object({ fullName: nameText(100) });
const bulkInput = z.object({ names: z.array(z.string().max(200)).min(1).max(200) });
const idParam = z.object({ id: z.uuid() });

interface ClassRow {
  id: string; name: string; grade: number | null; subject: string | null; school_year: string | null;
  archived_at: Date | null; created_at: Date; student_count: string;
}
const classJson = (c: ClassRow) => ({
  id: c.id, name: c.name, grade: c.grade, subject: c.subject, schoolYear: c.school_year,
  archived: !!c.archived_at, createdAt: c.created_at.toISOString(), studentCount: Number(c.student_count),
});
const studentJson = (s: { id: string; full_name: string; student_code: string; created_at: Date }) => ({
  id: s.id, fullName: s.full_name, studentCode: s.student_code, createdAt: s.created_at.toISOString(),
});

/** Trả về lớp thuộc giáo viên hiện tại, nếu không => 404 (không tiết lộ lớp của người khác). */
export async function ownClass(db: Db | DbClient, teacherId: string, classId: string) {
  const r = await db.query<{ id: string; name: string }>('SELECT id, name FROM classes WHERE id = $1 AND teacher_id = $2', [classId, teacherId]);
  if (!r.rows[0]) throw notFound('Không tìm thấy lớp.');
  return r.rows[0];
}

async function insertStudents(db: DbClient, classId: string, names: string[]) {
  const existing = new Set((await db.query<{ student_code: string }>('SELECT student_code FROM students WHERE class_id = $1', [classId])).rows.map((r) => r.student_code));
  const out = [];
  for (const fullName of names) {
    let code = newStudentCode();
    while (existing.has(code)) code = newStudentCode();
    existing.add(code);
    const r = await db.query<{ id: string; full_name: string; student_code: string; created_at: Date }>(
      'INSERT INTO students (class_id, full_name, student_code, created_at) VALUES ($1,$2,$3, clock_timestamp()) RETURNING id, full_name, student_code, created_at',
      [classId, fullName, code],
    );
    out.push(studentJson(r.rows[0]!));
  }
  return out;
}

/** Tách danh sách dán từ Excel/Word: mỗi dòng một học sinh; bỏ số thứ tự đầu dòng và cột phụ sau dấu tab. */
export function parseNameList(lines: string[]): string[] {
  return lines
    .flatMap((l) => l.split(/\r?\n/))
    .map((l) => l.split('\t').map((c) => c.trim()).filter((c) => c && !/^\d+[.)]?$/.test(c))[0] ?? '')
    .map((l) => l.replace(/^\d+[.)]\s+/, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);
}

const ip = (req: Request) => req.ip;

export function classesRouter(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth(ctx), requireActiveLicense(ctx));

  r.get(
    '/',
    ah(async (req, res) => {
      const rows = await ctx.db.query<ClassRow>(
        `SELECT c.*, (SELECT count(*) FROM students s WHERE s.class_id = c.id) AS student_count
           FROM classes c WHERE c.teacher_id = $1 ORDER BY c.archived_at NULLS FIRST, c.created_at DESC`,
        [req.user!.id],
      );
      res.json({ classes: rows.rows.map(classJson) });
    }),
  );

  r.post(
    '/',
    ah(async (req, res) => {
      const b = parse(classInput, req.body);
      const count = await ctx.db.query<{ n: string }>('SELECT count(*) AS n FROM classes WHERE teacher_id = $1', [req.user!.id]);
      if (Number(count.rows[0]!.n) >= 200) throw badRequest('too_many_classes', 'Tối đa 200 lớp mỗi giáo viên.');
      const row = await ctx.db.query<ClassRow>(
        `INSERT INTO classes (teacher_id, name, grade, subject, school_year) VALUES ($1,$2,$3,$4,$5) RETURNING *, 0 AS student_count`,
        [req.user!.id, b.name, b.grade ?? null, b.subject || null, b.schoolYear || null],
      );
      res.status(201).json(classJson(row.rows[0]!));
    }),
  );

  r.patch(
    '/:id',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      const b = parse(classPatch, req.body);
      await ownClass(ctx.db, req.user!.id, id);
      const row = await ctx.db.query<ClassRow>(
        `UPDATE classes SET
            name = COALESCE($2, name),
            grade = CASE WHEN $3::boolean THEN $4 ELSE grade END,
            subject = CASE WHEN $5::boolean THEN $6 ELSE subject END,
            school_year = CASE WHEN $7::boolean THEN $8 ELSE school_year END,
            archived_at = CASE WHEN $9::boolean IS NULL THEN archived_at WHEN $9 THEN COALESCE(archived_at, now()) ELSE NULL END,
            updated_at = now()
          WHERE id = $1
          RETURNING *, (SELECT count(*) FROM students s WHERE s.class_id = classes.id) AS student_count`,
        [id, b.name ?? null, b.grade !== undefined, b.grade ?? null, b.subject !== undefined, b.subject || null, b.schoolYear !== undefined, b.schoolYear || null, b.archived ?? null],
      );
      res.json(classJson(row.rows[0]!));
    }),
  );

  /** Xóa lớp: xóa vĩnh viễn danh sách học sinh và bài làm gắn với học sinh của lớp. */
  r.delete(
    '/:id',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      const c = await ownClass(ctx.db, req.user!.id, id);
      const n = await ctx.db.query<{ n: string }>('SELECT count(*) AS n FROM students WHERE class_id = $1', [id]);
      await ctx.db.query('DELETE FROM classes WHERE id = $1', [id]);
      await audit(ctx.db, { actorId: req.user!.id, action: 'class.delete', targetType: 'class', targetId: id, detail: { name: c.name, students: Number(n.rows[0]!.n) }, ip: ip(req) });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/:id/students',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      await ownClass(ctx.db, req.user!.id, id);
      const rows = await ctx.db.query<{ id: string; full_name: string; student_code: string; created_at: Date }>(
        'SELECT id, full_name, student_code, created_at FROM students WHERE class_id = $1 ORDER BY created_at, full_name',
        [id],
      );
      res.json({ students: rows.rows.map(studentJson) });
    }),
  );

  const MAX_STUDENTS = 100;
  const addStudents = async (req: Request, names: string[]) =>
    withTransaction(ctx.db, async (tx) => {
      const { id } = parse(idParam, req.params);
      await ownClass(tx, req.user!.id, id);
      await tx.query('SELECT 1 FROM classes WHERE id = $1 FOR UPDATE', [id]);
      const n = await tx.query<{ n: string }>('SELECT count(*) AS n FROM students WHERE class_id = $1', [id]);
      if (Number(n.rows[0]!.n) + names.length > MAX_STUDENTS) throw badRequest('too_many_students', `Một lớp tối đa ${MAX_STUDENTS} học sinh.`);
      return insertStudents(tx, id, names);
    });

  r.post(
    '/:id/students',
    ah(async (req, res) => {
      const b = parse(studentInput, req.body);
      const [s] = await addStudents(req, [b.fullName]);
      res.status(201).json(s);
    }),
  );

  /** Nhập nhiều học sinh: dán danh sách tên (mỗi dòng một người). */
  r.post(
    '/:id/students/bulk',
    ah(async (req, res) => {
      const b = parse(bulkInput, req.body);
      const names = parseNameList(b.names);
      if (!names.length) throw badRequest('empty_list', 'Danh sách không có tên học sinh nào.');
      for (const n of names) parse(studentInput, { fullName: n });
      res.status(201).json({ students: await addStudents(req, names) });
    }),
  );

  const studentParams = z.object({ id: z.uuid(), sid: z.uuid() });
  r.patch(
    '/:id/students/:sid',
    ah(async (req, res) => {
      const { id, sid } = parse(studentParams, req.params);
      const b = parse(studentInput.partial().extend({ regenerateCode: z.boolean().optional() }), req.body);
      await ownClass(ctx.db, req.user!.id, id);
      const code = b.regenerateCode ? newStudentCode() : null;
      const row = await ctx.db.query<{ id: string; full_name: string; student_code: string; created_at: Date }>(
        `UPDATE students SET full_name = COALESCE($3, full_name), student_code = COALESCE($4, student_code)
          WHERE id = $2 AND class_id = $1 RETURNING id, full_name, student_code, created_at`,
        [id, sid, b.fullName ?? null, code],
      );
      if (!row.rows[0]) throw notFound('Không tìm thấy học sinh.');
      res.json(studentJson(row.rows[0]));
    }),
  );

  /** Xóa học sinh: xóa luôn bài làm của học sinh trong mọi phiên (quyền xóa dữ liệu cá nhân). */
  r.delete(
    '/:id/students/:sid',
    ah(async (req, res) => {
      const { id, sid } = parse(studentParams, req.params);
      await ownClass(ctx.db, req.user!.id, id);
      const row = await ctx.db.query('DELETE FROM students WHERE id = $2 AND class_id = $1', [id, sid]);
      if (!row.rowCount) throw notFound('Không tìm thấy học sinh.');
      await audit(ctx.db, { actorId: req.user!.id, action: 'student.delete', targetType: 'student', targetId: sid, detail: { classId: id }, ip: ip(req) });
      res.json({ ok: true });
    }),
  );

  return r;
}
