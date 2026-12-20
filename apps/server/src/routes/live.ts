import { randomBytes, randomInt } from 'node:crypto';
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  checkQuestions, gradeItem, isSurvey, liveAnswerSchema, liveItemSchema, makeRightOrder, revealItem, toStudentItem, validateSurveyAnswer, wordFrequencies,
  type LiveAnswer, type LiveItem, type Question, type StudentAnswer,
} from '@edu/ai-engine';
import { slideSchema, studentSafeSlide, type Slide } from '@edu/document-export/slides';
import { withTransaction, type DbClient } from '@edu/database';
import { ah, badRequest, conflict, HttpError, notFound, parse, unauthorized } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import type { AppContext } from '../lib/context.js';
import { hashToken } from '../lib/tokens.js';
import { requireAuth } from '../middleware/auth.js';
import { requireActiveLicense } from '../middleware/license.js';
import { ownClass } from './classes.js';

/** Điểm mặc định theo dạng câu khi câu hỏi không ghi điểm (theo cấu trúc đề 2025). */
export function defaultPoints(q: LiveItem): number {
  if (isSurvey(q)) return 0;
  if (q.points !== undefined) return q.points;
  switch (q.type) {
    case 'mcq': return 0.25;
    case 'true_false': return 1;
    case 'short_answer': return 0.5;
    case 'essay': return q.rubric.reduce((s, r) => s + r.points, 0) || 1;
    default: return 1;
  }
}

/** Kiểm tra bài làm khớp cấu trúc câu hỏi (số phương án, số ý, số chỗ trống...). */
export function validateAnswerShape(q: LiveItem, a: LiveAnswer): string | null {
  if (a.type !== q.type) return 'Dạng bài làm không khớp câu hỏi';
  if (isSurvey(q)) return validateSurveyAnswer(q, a);
  switch (q.type) {
    case 'mcq':
      return (a as Extract<StudentAnswer, { type: 'mcq' }>).choice < q.options.length ? null : 'Phương án không tồn tại';
    case 'true_false':
      return (a as Extract<StudentAnswer, { type: 'true_false' }>).values.length === q.statements.length ? null : 'Số ý trả lời không khớp';
    case 'fill_blank':
      return (a as Extract<StudentAnswer, { type: 'fill_blank' }>).blanks.length === q.answers.length ? null : 'Số chỗ trống không khớp';
    case 'matching': {
      const m = (a as Extract<StudentAnswer, { type: 'matching' }>).map;
      if (m.length !== q.pairs.length) return 'Số mục ghép không khớp';
      return m.every((v) => v === null || v < q.pairs.length) ? null : 'Mục ghép không tồn tại';
    }
    default:
      return null;
  }
}

const createInput = z
  .object({
    title: z.string().trim().min(1).max(200),
    classId: z.uuid().nullable().optional(),
    mode: z.enum(['roster', 'open']),
    questions: z
      .array(z.object({ question: liveItemSchema, points: z.number().min(0).max(100).optional(), slideIndex: z.number().int().min(0).max(299).optional() }))
      .max(100),
    /** Bài trình chiếu kèm theo (trình chiếu kèm lớp học): điện thoại học sinh hiện slide giáo viên đang chiếu. */
    deck: z.object({ theme: z.enum(['light', 'navy']), slides: z.array(slideSchema).min(1).max(300) }).optional(),
  })
  .refine((b) => b.questions.length > 0 || !!b.deck, { message: 'Cần ít nhất một câu hỏi hoặc một bài trình chiếu', path: ['questions'] })
  .refine((b) => !b.deck || b.questions.every((q) => q.slideIndex === undefined || q.slideIndex < b.deck!.slides.length), {
    message: 'Hoạt động gắn với slide không tồn tại',
    path: ['questions'],
  });
const idParam = z.object({ id: z.uuid() });
const qParams = z.object({ id: z.uuid(), qid: z.uuid() });

interface SessionRow {
  id: string; teacher_id: string; class_id: string | null; title: string; join_code: string; mode: 'roster' | 'open';
  status: 'open' | 'ended'; current_question_id: string | null; created_at: Date; ended_at: Date | null;
  slides: Slide[] | null; slide_theme: 'light' | 'navy' | null; current_slide: number | null; max_slide: number | null;
}
interface SqRow {
  id: string; session_id: string; seq: number; question: LiveItem; points: string; right_order: number[] | null;
  status: 'pending' | 'open' | 'closed'; revealed: boolean; opened_at: Date | null; closed_at: Date | null; slide_index: number | null;
}
interface RespRow {
  id: string; session_question_id: string; participant_id: string; answer: LiveAnswer; score: string | null;
  max_score: string; is_correct: boolean | null; graded_by: 'auto' | 'teacher' | null; submitted_at: Date;
}
const num = (v: string | null) => (v === null ? null : Number(v));

function joinUrl(ctx: AppContext, req: Request, code: string) {
  const base = ctx.publicBaseUrl?.() ?? ctx.config.PUBLIC_BASE_URL ?? `${req.protocol}://${req.get('host')}`;
  return `${base.replace(/\/+$/, '')}/join/?code=${code}`;
}

async function ownSession(db: AppContext['db'] | DbClient, teacherId: string, id: string, lock = false) {
  const r = await db.query<SessionRow>(`SELECT * FROM live_sessions WHERE id = $1 AND teacher_id = $2${lock ? ' FOR UPDATE' : ''}`, [id, teacherId]);
  if (!r.rows[0]) throw notFound('Không tìm thấy phiên học.');
  return r.rows[0];
}

/** Thống kê một câu: số bài nộp, số đúng, điểm TB, phân bố lựa chọn. */
function questionStats(q: SqRow, resp: RespRow[]) {
  const qq = q.question;
  const scored = resp.filter((r) => r.score !== null);
  let distribution: number[] | null = null;
  let words: { word: string; count: number }[] | null = null;
  if (qq.type === 'mcq' || qq.type === 'poll') {
    distribution = qq.options.map(() => 0);
    for (const r of resp) if (r.answer.type === 'mcq' || r.answer.type === 'poll') distribution[r.answer.choice] = (distribution[r.answer.choice] ?? 0) + 1;
  } else if (qq.type === 'word_cloud') {
    words = wordFrequencies(resp.map((r) => (r.answer.type === 'word_cloud' ? r.answer.words : [])));
  } else if (qq.type === 'true_false') {
    // Số học sinh chọn "Đúng" cho từng ý.
    distribution = qq.statements.map((_, i) => resp.filter((r) => r.answer.type === 'true_false' && r.answer.values[i] === true).length);
  }
  return {
    answered: resp.length,
    correct: resp.filter((r) => r.is_correct === true).length,
    pendingManual: resp.length - scored.length,
    avgScore: isSurvey(qq) ? null : scored.length ? Math.round((scored.reduce((s, r) => s + Number(r.score), 0) / scored.length) * 1000) / 1000 : null,
    distribution,
    words,
  };
}

async function sessionDetail(ctx: AppContext, req: Request, s: SessionRow) {
  const [qs, ps, rs, cls] = await Promise.all([
    ctx.db.query<SqRow>('SELECT * FROM session_questions WHERE session_id = $1 ORDER BY seq', [s.id]),
    ctx.db.query<{ id: string; student_id: string | null; display_name: string; joined_at: Date; last_seen_at: Date; student_code: string | null }>(
      `SELECT p.id, p.student_id, p.display_name, p.joined_at, p.last_seen_at, st.student_code
         FROM participants p LEFT JOIN students st ON st.id = p.student_id WHERE p.session_id = $1 ORDER BY p.joined_at`,
      [s.id],
    ),
    ctx.db.query<RespRow>(
      'SELECT r.* FROM responses r JOIN session_questions q ON q.id = r.session_question_id WHERE q.session_id = $1',
      [s.id],
    ),
    s.class_id
      ? ctx.db.query<{ name: string; n: string }>('SELECT c.name, (SELECT count(*) FROM students WHERE class_id = c.id) AS n FROM classes c WHERE c.id = $1', [s.class_id])
      : Promise.resolve(null),
  ]);
  const byQ = new Map<string, RespRow[]>();
  const byP = new Map<string, RespRow[]>();
  for (const r of rs.rows) {
    byQ.set(r.session_question_id, [...(byQ.get(r.session_question_id) ?? []), r]);
    byP.set(r.participant_id, [...(byP.get(r.participant_id) ?? []), r]);
  }
  const openedMax = qs.rows.filter((q) => q.opened_at).reduce((sum, q) => sum + Number(q.points), 0);
  return {
    id: s.id,
    title: s.title,
    joinCode: s.join_code,
    joinUrl: joinUrl(ctx, req, s.join_code),
    publicBaseUrlConfigured: !!(ctx.publicBaseUrl?.() ?? ctx.config.PUBLIC_BASE_URL),
    mode: s.mode,
    status: s.status,
    classId: s.class_id,
    className: cls?.rows[0]?.name ?? null,
    rosterSize: cls ? Number(cls.rows[0]?.n ?? 0) : null,
    currentQuestionId: s.current_question_id,
    slideCount: s.slides?.length ?? 0,
    currentSlide: s.current_slide,
    maxSlide: s.max_slide,
    createdAt: s.created_at.toISOString(),
    endedAt: s.ended_at?.toISOString() ?? null,
    questions: qs.rows.map((q) => ({
      id: q.id,
      seq: q.seq,
      question: q.question,
      points: Number(q.points),
      rightOrder: q.right_order,
      status: q.status,
      revealed: q.revealed,
      slideIndex: q.slide_index,
      openedAt: q.opened_at?.toISOString() ?? null,
      closedAt: q.closed_at?.toISOString() ?? null,
      stats: questionStats(q, byQ.get(q.id) ?? []),
    })),
    participants: ps.rows.map((p) => {
      const mine = byP.get(p.id) ?? [];
      return {
        id: p.id,
        displayName: p.display_name,
        studentId: p.student_id,
        studentCode: p.student_code,
        joinedAt: p.joined_at.toISOString(),
        online: ctx.live.isOnline(p.id),
        answered: mine.length,
        score: Math.round(mine.reduce((sum, r) => sum + Number(r.score ?? 0), 0) * 1000) / 1000,
        maxScore: openedMax,
        pendingManual: mine.filter((r) => r.score === null).length,
      };
    }),
  };
}

/** Sinh mã vào lớp 6 chữ số, duy nhất giữa các phiên đang mở. */
async function insertSession(tx: DbClient, teacherId: string, b: z.infer<typeof createInput>) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    try {
      await tx.query('SAVEPOINT code_try');
      const r = await tx.query<SessionRow>(
        `INSERT INTO live_sessions (teacher_id, class_id, title, join_code, mode, slides, slide_theme, current_slide, max_slide)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING *`,
        [teacherId, b.classId ?? null, b.title, code, b.mode, b.deck ? JSON.stringify(b.deck.slides.map(studentSafeSlide)) : null, b.deck?.theme ?? null, b.deck ? 0 : null],
      );
      await tx.query('RELEASE SAVEPOINT code_try');
      return r.rows[0]!;
    } catch (err) {
      if ((err as { code?: string }).code !== '23505') throw err;
      await tx.query('ROLLBACK TO SAVEPOINT code_try');
    }
  }
  throw new HttpError(503, 'code_exhausted', 'Không tạo được mã vào lớp. Vui lòng thử lại.');
}

/** API giáo viên: quản lý phiên học trực tiếp. */
export function liveTeacherRouter(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth(ctx), requireActiveLicense(ctx));

  r.get(
    '/sessions',
    ah(async (req, res) => {
      const rows = await ctx.db.query<SessionRow & { class_name: string | null; participants: string; questions: string }>(
        `SELECT s.*, c.name AS class_name,
                (SELECT count(*) FROM participants p WHERE p.session_id = s.id) AS participants,
                (SELECT count(*) FROM session_questions q WHERE q.session_id = s.id) AS questions
           FROM live_sessions s LEFT JOIN classes c ON c.id = s.class_id
          WHERE s.teacher_id = $1 ORDER BY s.created_at DESC LIMIT 200`,
        [req.user!.id],
      );
      res.json({
        sessions: rows.rows.map((s) => ({
          id: s.id, title: s.title, joinCode: s.join_code, mode: s.mode, status: s.status, classId: s.class_id, className: s.class_name, hasSlides: s.slides !== null,
          participants: Number(s.participants), questions: Number(s.questions), createdAt: s.created_at.toISOString(), endedAt: s.ended_at?.toISOString() ?? null,
        })),
      });
    }),
  );

  r.post(
    '/sessions',
    ah(async (req, res) => {
      const b = parse(createInput, req.body);
      // Kiểm tra nhất quán các câu có đáp án (khảo sát không có đáp án nên không cần).
      const graded = b.questions.map((x, i) => ({ q: x.question, i })).filter((x): x is { q: Question; i: number } => !isSurvey(x.q));
      const errors = checkQuestions(graded.map((x) => x.q))
        .filter((i) => i.severity === 'error')
        .map((e) => ({ ...e, index: graded[e.index]!.i }));
      if (errors.length) {
        throw badRequest('inconsistent_questions', `Câu ${errors[0]!.index + 1}: ${errors[0]!.message}`, errors);
      }
      if (b.mode === 'roster' && !b.classId) throw badRequest('class_required', 'Chế độ "theo danh sách lớp" cần chọn lớp.');
      const open = await ctx.db.query<{ n: string }>("SELECT count(*) AS n FROM live_sessions WHERE teacher_id = $1 AND status = 'open'", [req.user!.id]);
      if (Number(open.rows[0]!.n) >= 5) throw conflict('too_many_open', 'Bạn đang có 5 phiên mở. Hãy kết thúc bớt phiên cũ.');
      const s = await withTransaction(ctx.db, async (tx) => {
        if (b.classId) {
          await ownClass(tx, req.user!.id, b.classId);
          if (b.mode === 'roster') {
            const n = await tx.query<{ n: string }>('SELECT count(*) AS n FROM students WHERE class_id = $1', [b.classId]);
            if (Number(n.rows[0]!.n) === 0) throw badRequest('empty_class', 'Lớp chưa có học sinh. Hãy thêm danh sách học sinh trước.');
          }
        }
        const s = await insertSession(tx, req.user!.id, b);
        let seq = 0;
        for (const item of b.questions) {
          const q = item.question;
          await tx.query('INSERT INTO session_questions (session_id, seq, question, points, right_order, slide_index) VALUES ($1,$2,$3,$4,$5,$6)', [
            s.id,
            ++seq,
            JSON.stringify(q),
            isSurvey(q) ? 0 : (item.points ?? defaultPoints(q)),
            q.type === 'matching' ? makeRightOrder(q.pairs.length) : null,
            b.deck ? (item.slideIndex ?? null) : null,
          ]);
        }
        return s;
      });
      await audit(ctx.db, { actorId: req.user!.id, action: 'live.create', targetType: 'live_session', targetId: s.id, detail: { questions: b.questions.length, mode: b.mode, slides: b.deck?.slides.length ?? 0 }, ip: req.ip });
      res.status(201).json(await sessionDetail(ctx, req, s));
    }),
  );

  r.get(
    '/sessions/:id',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await sessionDetail(ctx, req, await ownSession(ctx.db, req.user!.id, id)));
    }),
  );

  /** Thao tác trên câu hỏi: open (mở nhận bài, đóng câu đang mở khác), close (ngừng nhận), reveal (công bố đáp án). */
  r.post(
    '/sessions/:id/questions/:qid/:action',
    ah(async (req, res) => {
      const { id, qid } = parse(qParams, req.params);
      const action = parse(z.enum(['open', 'close', 'reveal']), req.params.action);
      await withTransaction(ctx.db, async (tx) => {
        const s = await ownSession(tx, req.user!.id, id, true);
        if (s.status !== 'open') throw conflict('session_ended', 'Phiên học đã kết thúc.');
        const q = (await tx.query<SqRow>('SELECT * FROM session_questions WHERE id = $1 AND session_id = $2', [qid, id])).rows[0];
        if (!q) throw notFound('Không tìm thấy câu hỏi.');
        if (action === 'open') {
          if (q.revealed) throw conflict('already_revealed', 'Câu này đã công bố đáp án, không thể mở lại.');
          await tx.query("UPDATE session_questions SET status = 'closed', closed_at = now() WHERE session_id = $1 AND status = 'open' AND id <> $2", [id, qid]);
          await tx.query("UPDATE session_questions SET status = 'open', opened_at = COALESCE(opened_at, now()), closed_at = NULL WHERE id = $1", [qid]);
          await tx.query('UPDATE live_sessions SET current_question_id = $2 WHERE id = $1', [id, qid]);
        } else if (action === 'close') {
          if (q.status !== 'open') throw conflict('not_open', 'Câu hỏi đang không mở.');
          await tx.query("UPDATE session_questions SET status = 'closed', closed_at = now() WHERE id = $1", [qid]);
        } else {
          if (q.status === 'pending') throw conflict('not_opened', 'Chưa mở câu này nên chưa thể công bố đáp án.');
          await tx.query("UPDATE session_questions SET status = 'closed', closed_at = COALESCE(closed_at, now()), revealed = true WHERE id = $1", [qid]);
          await tx.query('UPDATE live_sessions SET current_question_id = $2 WHERE id = $1', [id, qid]);
        }
      });
      ctx.live.emit({ sessionId: id, kind: 'state', audience: 'all' });
      res.json(await sessionDetail(ctx, req, await ownSession(ctx.db, req.user!.id, id)));
    }),
  );

  /** Trình chiếu kèm lớp học: đổi slide đang chiếu; điện thoại học sinh chuyển theo. */
  r.post(
    '/sessions/:id/slide',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      const { index } = parse(z.object({ index: z.number().int().min(0).max(299) }), req.body);
      const s = await ownSession(ctx.db, req.user!.id, id);
      if (!s.slides) throw badRequest('no_slides', 'Phiên này không gắn bài trình chiếu.');
      if (s.status !== 'open') throw conflict('session_ended', 'Phiên học đã kết thúc.');
      if (index >= s.slides.length) throw badRequest('slide_out_of_range', 'Slide không tồn tại.');
      await ctx.db.query('UPDATE live_sessions SET current_slide = $2, max_slide = GREATEST(COALESCE(max_slide, 0), $2) WHERE id = $1', [id, index]);
      ctx.live.emit({ sessionId: id, kind: 'state', audience: 'participants' });
      res.json({ ok: true, currentSlide: index, maxSlide: Math.max(s.max_slide ?? 0, index) });
    }),
  );

  /** Ảnh dùng trong slide (khóa = mã ảnh trong bài trình chiếu). Giới hạn 6 MB/ảnh, 120 MB/phiên. */
  r.put(
    '/sessions/:id/assets/:key',
    ah(async (req, res) => {
      const { id, key } = parse(z.object({ id: z.uuid(), key: z.string().regex(/^[A-Za-z0-9:_-]{1,64}$/, 'Mã ảnh không hợp lệ') }), req.params);
      const b = parse(z.object({ mime: z.enum(['image/png', 'image/jpeg', 'image/webp']), data: z.string().min(4).max(8_400_000) }), req.body);
      const s = await ownSession(ctx.db, req.user!.id, id);
      if (!s.slides) throw badRequest('no_slides', 'Phiên này không gắn bài trình chiếu.');
      const buf = Buffer.from(b.data, 'base64');
      if (!buf.length || buf.length > 6 * 1024 * 1024) throw badRequest('asset_too_large', 'Ảnh quá lớn (tối đa 6 MB).');
      const okSig =
        (b.mime === 'image/png' && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
        (b.mime === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8) ||
        (b.mime === 'image/webp' && buf.subarray(8, 12).toString('latin1') === 'WEBP');
      if (!okSig) throw badRequest('asset_type', 'Tệp không đúng định dạng ảnh đã khai báo.');
      const used = await ctx.db.query<{ n: string; total: string }>('SELECT count(*) AS n, COALESCE(sum(size), 0) AS total FROM live_assets WHERE session_id = $1 AND key <> $2', [id, key]);
      if (Number(used.rows[0]!.n) >= 300 || Number(used.rows[0]!.total) + buf.length > 120 * 1024 * 1024)
        throw badRequest('assets_full', 'Ảnh của bài trình chiếu vượt giới hạn 120 MB mỗi phiên.');
      await ctx.db.query(
        `INSERT INTO live_assets (session_id, key, mime, data, size) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (session_id, key) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, size = EXCLUDED.size, created_at = now()`,
        [id, key, b.mime, buf, buf.length],
      );
      res.json({ ok: true, size: buf.length });
    }),
  );

  /** Ẩn (xóa) một câu trả lời — ví dụ từ không phù hợp trong đám mây từ. Học sinh được gửi lại khi hoạt động còn mở. */
  r.delete(
    '/sessions/:id/responses/:rid',
    ah(async (req, res) => {
      const { id, rid } = parse(z.object({ id: z.uuid(), rid: z.uuid() }), req.params);
      await ownSession(ctx.db, req.user!.id, id);
      const d = await ctx.db.query<{ participant_id: string }>(
        'DELETE FROM responses r USING session_questions q WHERE r.id = $1 AND q.id = r.session_question_id AND q.session_id = $2 RETURNING r.participant_id',
        [rid, id],
      );
      if (!d.rows[0]) throw notFound('Không tìm thấy câu trả lời.');
      await audit(ctx.db, { actorId: req.user!.id, action: 'live.response_delete', targetType: 'live_session', targetId: id, detail: { response: rid }, ip: req.ip });
      ctx.live.emit({ sessionId: id, kind: 'responses', audience: 'teacher' });
      ctx.live.emit({ sessionId: id, kind: 'state', audience: 'participant', participantId: d.rows[0].participant_id });
      res.json({ ok: true });
    }),
  );

  r.post(
    '/sessions/:id/end',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      await withTransaction(ctx.db, async (tx) => {
        const s = await ownSession(tx, req.user!.id, id, true);
        if (s.status === 'ended') return;
        await tx.query("UPDATE session_questions SET status = 'closed', closed_at = now() WHERE session_id = $1 AND status = 'open'", [id]);
        await tx.query("UPDATE live_sessions SET status = 'ended', ended_at = now() WHERE id = $1", [id]);
      });
      ctx.live.emit({ sessionId: id, kind: 'ended', audience: 'all' });
      res.json(await sessionDetail(ctx, req, await ownSession(ctx.db, req.user!.id, id)));
    }),
  );

  r.delete(
    '/sessions/:id',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      const s = await ownSession(ctx.db, req.user!.id, id);
      await ctx.db.query('DELETE FROM live_sessions WHERE id = $1', [id]);
      await audit(ctx.db, { actorId: req.user!.id, action: 'live.delete', targetType: 'live_session', targetId: id, detail: { title: s.title }, ip: req.ip });
      ctx.live.emit({ sessionId: id, kind: 'ended', audience: 'all' });
      res.json({ ok: true });
    }),
  );

  /** Mời học sinh ra khỏi phiên (xóa người tham gia và bài làm trong phiên). */
  r.delete(
    '/sessions/:id/participants/:pid',
    ah(async (req, res) => {
      const { id, pid } = parse(z.object({ id: z.uuid(), pid: z.uuid() }), req.params);
      await ownSession(ctx.db, req.user!.id, id);
      const d = await ctx.db.query('DELETE FROM participants WHERE id = $1 AND session_id = $2', [pid, id]);
      if (!d.rowCount) throw notFound('Không tìm thấy học sinh trong phiên.');
      ctx.live.emit({ sessionId: id, kind: 'kicked', audience: 'participant', participantId: pid });
      ctx.live.emit({ sessionId: id, kind: 'participants', audience: 'teacher' });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/sessions/:id/questions/:qid/responses',
    ah(async (req, res) => {
      const { id, qid } = parse(qParams, req.params);
      await ownSession(ctx.db, req.user!.id, id);
      const rows = await ctx.db.query<RespRow & { display_name: string }>(
        `SELECT r.*, p.display_name FROM responses r JOIN participants p ON p.id = r.participant_id
           JOIN session_questions q ON q.id = r.session_question_id
          WHERE r.session_question_id = $1 AND q.session_id = $2 ORDER BY r.submitted_at`,
        [qid, id],
      );
      res.json({
        responses: rows.rows.map((x) => ({
          id: x.id, participantId: x.participant_id, displayName: x.display_name, answer: x.answer,
          score: num(x.score), maxScore: Number(x.max_score), isCorrect: x.is_correct, gradedBy: x.graded_by, submittedAt: x.submitted_at.toISOString(),
        })),
      });
    }),
  );

  /** Giáo viên chấm/ghi đè điểm (bắt buộc với tự luận). */
  r.put(
    '/sessions/:id/responses/:rid/score',
    ah(async (req, res) => {
      const { id, rid } = parse(z.object({ id: z.uuid(), rid: z.uuid() }), req.params);
      const b = parse(z.object({ score: z.number().min(0).max(100) }), req.body);
      await ownSession(ctx.db, req.user!.id, id);
      const cur = await ctx.db.query<{ max_score: string; participant_id: string }>(
        'SELECT r.max_score, r.participant_id FROM responses r JOIN session_questions q ON q.id = r.session_question_id WHERE r.id = $1 AND q.session_id = $2',
        [rid, id],
      );
      const row = cur.rows[0];
      if (!row) throw notFound('Không tìm thấy bài làm.');
      if (b.score > Number(row.max_score)) throw badRequest('score_too_high', `Điểm tối đa của câu là ${Number(row.max_score)}.`);
      await ctx.db.query(
        "UPDATE responses SET score = $2, is_correct = ($2 >= max_score), graded_by = 'teacher', updated_at = now() WHERE id = $1",
        [rid, b.score],
      );
      ctx.live.emit({ sessionId: id, kind: 'responses', audience: 'teacher' });
      ctx.live.emit({ sessionId: id, kind: 'state', audience: 'participant', participantId: row.participant_id });
      res.json({ ok: true });
    }),
  );

  /** Bảng điểm CSV (UTF-8 BOM để Excel đọc đúng tiếng Việt). */
  r.get(
    '/sessions/:id/export.csv',
    ah(async (req, res) => {
      const { id } = parse(idParam, req.params);
      const d = await sessionDetail(ctx, req, await ownSession(ctx.db, req.user!.id, id));
      const rs = await ctx.db.query<RespRow>(
        'SELECT r.* FROM responses r JOIN session_questions q ON q.id = r.session_question_id WHERE q.session_id = $1',
        [id],
      );
      const score = new Map(rs.rows.map((x) => [`${x.participant_id}:${x.session_question_id}`, x.score]));
      const opened = d.questions.filter((q) => q.openedAt && !isSurvey(q.question));
      const header = ['STT', 'Họ và tên', 'Mã HS', ...opened.map((q) => `Câu ${q.seq} (${q.points}đ)`), 'Tổng điểm', 'Điểm tối đa'];
      const lines = [header];
      d.participants.forEach((p, i) => {
        const cells = opened.map((q) => {
          const k = `${p.id}:${q.id}`;
          if (!score.has(k)) return '';
          const v = score.get(k);
          return v === null ? 'chờ chấm' : String(Number(v));
        });
        lines.push([String(i + 1), p.displayName, p.studentCode ?? '', ...cells, String(p.score), String(p.maxScore)]);
      });
      const csv = '\ufeff' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="phien-${d.joinCode}.csv"`);
      res.send(csv);
    }),
  );

  return r;
}

/** Ô CSV an toàn: đặt trong ngoặc kép và chặn công thức (CSV injection) với ô bắt đầu bằng = + - @. */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ===================== API học sinh (không cần tài khoản) =====================

const PARTICIPANT_HEADER = 'x-participant-token';

interface ParticipantCtx {
  id: string; session_id: string; display_name: string; status: 'open' | 'ended'; title: string; current_question_id: string | null;
  current_slide: number | null; max_slide: number | null;
}

async function participantFromReq(ctx: AppContext, req: Request): Promise<ParticipantCtx> {
  const tok = req.get(PARTICIPANT_HEADER);
  if (!tok || tok.length > 100) throw unauthorized('Chưa vào lớp hoặc phiên đã bị xóa.', 'participant_required');
  return participantFromToken(ctx, tok);
}

export async function participantFromToken(ctx: AppContext, tok: string): Promise<ParticipantCtx> {
  const r = await ctx.db.query<ParticipantCtx>(
    `UPDATE participants p SET last_seen_at = now() FROM live_sessions s
      WHERE p.token_hash = $1 AND s.id = p.session_id
      RETURNING p.id, p.session_id, p.display_name, s.status, s.title, s.current_question_id, s.current_slide, s.max_slide`,
    [hashToken(tok)],
  );
  if (!r.rows[0]) throw unauthorized('Chưa vào lớp hoặc phiên đã bị xóa.', 'participant_required');
  return r.rows[0];
}

const joinInput = z.object({
  code: z.string().regex(/^\d{6}$/, 'Mã vào lớp gồm 6 chữ số'),
  name: z.string().trim().min(1, 'Hãy nhập tên').max(60).regex(/^[^<>]*$/, 'Tên không được chứa ký tự < >').optional(),
  studentCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,12}$/, 'Mã học sinh không hợp lệ').optional(),
});

export function liveStudentRouter(ctx: AppContext) {
  const r = Router();
  const test = ctx.config.NODE_ENV === 'test';
  // Cả trường thường dùng chung một IP (NAT): mặc định 400 lượt/phút, đủ cho nhiều lớp vào cùng lúc.
  // Mã 6 chữ số có 10^6 khả năng nên tốc độ này vẫn làm việc dò mã vô ích (phiên còn tự hết hạn).
  const joinLimiter = rateLimit({
    windowMs: 60_000,
    limit: ctx.config.LIVE_JOIN_LIMIT_PER_IP,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Quá nhiều lượt vào lớp từ mạng này. Vui lòng đợi một phút.' } },
  });
  // Giới hạn theo từng học sinh (token), không theo IP.
  const perParticipant = rateLimit({
    windowMs: 60_000,
    limit: test ? 10_000 : 240,
    keyGenerator: (req) => hashToken(req.get(PARTICIPANT_HEADER) ?? 'none'),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Thao tác quá nhanh. Vui lòng đợi một chút.' } },
  });

  r.get(
    '/session/:code',
    joinLimiter,
    ah(async (req, res) => {
      const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/, 'Mã vào lớp gồm 6 chữ số') }), req.params);
      const s = await ctx.db.query<{ title: string; mode: string; class_name: string | null }>(
        "SELECT s.title, s.mode, c.name AS class_name FROM live_sessions s LEFT JOIN classes c ON c.id = s.class_id WHERE s.join_code = $1 AND s.status = 'open'",
        [code],
      );
      if (!s.rows[0]) throw notFound('Mã vào lớp không đúng hoặc phiên đã kết thúc.');
      res.json({ title: s.rows[0].title, mode: s.rows[0].mode, className: s.rows[0].class_name });
    }),
  );

  r.post(
    '/join',
    joinLimiter,
    ah(async (req, res) => {
      const b = parse(joinInput, req.body);
      const out = await withTransaction(ctx.db, async (tx) => {
        const s = (await tx.query<SessionRow>("SELECT * FROM live_sessions WHERE join_code = $1 AND status = 'open'", [b.code])).rows[0];
        if (!s) throw notFound('Mã vào lớp không đúng hoặc phiên đã kết thúc.');
        const token = randomBytes(32).toString('base64url');
        const n = await tx.query<{ n: string }>('SELECT count(*) AS n FROM participants WHERE session_id = $1', [s.id]);
        if (Number(n.rows[0]!.n) >= 300) throw conflict('session_full', 'Phiên học đã đủ 300 người tham gia.');
        if (s.mode === 'roster') {
          if (!b.studentCode) throw badRequest('student_code_required', 'Hãy nhập mã học sinh giáo viên đã phát.');
          const st = (await tx.query<{ id: string; full_name: string }>('SELECT id, full_name FROM students WHERE class_id = $1 AND student_code = $2', [s.class_id, b.studentCode])).rows[0];
          // Không tiết lộ danh sách lớp: chỉ báo mã không đúng.
          if (!st) throw badRequest('invalid_student_code', 'Mã học sinh không đúng. Hãy kiểm tra lại với giáo viên.');
          // Vào lại (thiết bị khác) => cấp token mới, token cũ mất hiệu lực.
          const p = await tx.query<{ id: string }>(
            `INSERT INTO participants (session_id, student_id, display_name, token_hash) VALUES ($1,$2,$3,$4)
             ON CONFLICT (session_id, student_id) WHERE student_id IS NOT NULL
             DO UPDATE SET token_hash = EXCLUDED.token_hash, last_seen_at = now() RETURNING id`,
            [s.id, st.id, st.full_name, hashToken(token)],
          );
          return { token, participantId: p.rows[0]!.id, displayName: st.full_name, sessionId: s.id };
        }
        if (!b.name) throw badRequest('name_required', 'Hãy nhập tên của em.');
        try {
          await tx.query('SAVEPOINT name_try');
          const p = await tx.query<{ id: string }>(
            'INSERT INTO participants (session_id, display_name, token_hash) VALUES ($1,$2,$3) RETURNING id',
            [s.id, b.name, hashToken(token)],
          );
          return { token, participantId: p.rows[0]!.id, displayName: b.name, sessionId: s.id };
        } catch (err) {
          if ((err as { code?: string }).code === '23505') throw conflict('name_taken', 'Tên này đã có người dùng trong phiên. Hãy thêm họ hoặc số thứ tự.');
          throw err;
        }
      });
      ctx.live.emit({ sessionId: out.sessionId, kind: 'participants', audience: 'teacher' });
      res.status(201).json(out);
    }),
  );

  r.get(
    '/state',
    perParticipant,
    ah(async (req, res) => {
      const p = await participantFromReq(ctx, req);
      res.json(await studentState(ctx, p));
    }),
  );

  r.post(
    '/answer',
    perParticipant,
    ah(async (req, res) => {
      const p = await participantFromReq(ctx, req);
      const b = parse(z.object({ questionId: z.uuid(), answer: liveAnswerSchema }), req.body);
      await withTransaction(ctx.db, async (tx) => {
        const q = (
          await tx.query<SqRow & { s_status: string }>(
            'SELECT q.*, s.status AS s_status FROM session_questions q JOIN live_sessions s ON s.id = q.session_id WHERE q.id = $1 AND q.session_id = $2 FOR SHARE OF q',
            [b.questionId, p.session_id],
          )
        ).rows[0];
        if (!q) throw notFound('Không tìm thấy câu hỏi.');
        if (q.s_status !== 'open' || q.status !== 'open') throw conflict('question_closed', 'Câu hỏi đã đóng, không thể nộp bài.');
        const shapeErr = validateAnswerShape(q.question, b.answer);
        if (shapeErr) throw badRequest('invalid_answer', shapeErr);
        const g = gradeItem(q.question, b.answer, Number(q.points), q.right_order ?? undefined);
        await tx.query(
          `INSERT INTO responses (session_question_id, participant_id, answer, score, max_score, is_correct, graded_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (session_question_id, participant_id)
           DO UPDATE SET answer = EXCLUDED.answer, score = EXCLUDED.score, max_score = EXCLUDED.max_score,
                         is_correct = EXCLUDED.is_correct, graded_by = EXCLUDED.graded_by, updated_at = now()`,
          [q.id, p.id, JSON.stringify(b.answer), g.score, g.maxScore, g.isCorrect, g.score === null ? null : 'auto'],
        );
      });
      ctx.live.emit({ sessionId: p.session_id, kind: 'responses', audience: 'teacher' });
      res.json(await studentState(ctx, p));
    }),
  );

  /** Xem lại một slide đã chiếu (không xem trước slide giáo viên chưa chiếu). */
  r.get(
    '/slide/:index',
    perParticipant,
    ah(async (req, res) => {
      const { index } = parse(z.object({ index: z.coerce.number().int().min(0).max(299) }), req.params);
      const p = await participantFromReq(ctx, req);
      const s = (await ctx.db.query<Pick<SessionRow, 'slides' | 'slide_theme' | 'max_slide'>>('SELECT slides, slide_theme, max_slide FROM live_sessions WHERE id = $1', [p.session_id])).rows[0];
      if (!s?.slides) throw notFound('Phiên này không có bài trình chiếu.');
      if (index > (s.max_slide ?? 0) || index >= s.slides.length) throw notFound('Giáo viên chưa chiếu slide này.');
      res.json({ index, total: s.slides.length, theme: s.slide_theme ?? 'light', slide: s.slides[index] });
    }),
  );

  // Ảnh của slide: theo token học sinh (tải bằng fetch có tiêu đề token), chỉ ảnh thuộc phiên của em.
  const assetLimiter = rateLimit({
    windowMs: 60_000,
    limit: test ? 10_000 : 400,
    keyGenerator: (req) => hashToken(req.get(PARTICIPANT_HEADER) ?? 'none'),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Thao tác quá nhanh. Vui lòng đợi một chút.' } },
  });
  r.get(
    '/asset/:key',
    assetLimiter,
    ah(async (req, res) => {
      const { key } = parse(z.object({ key: z.string().regex(/^[A-Za-z0-9:_-]{1,64}$/) }), req.params);
      const p = await participantFromReq(ctx, req);
      const a = (await ctx.db.query<{ mime: string; data: Buffer | Uint8Array }>('SELECT mime, data FROM live_assets WHERE session_id = $1 AND key = $2', [p.session_id, key])).rows[0];
      if (!a) throw notFound('Không tìm thấy ảnh.');
      res.setHeader('Content-Type', a.mime);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(Buffer.from(a.data));
    }),
  );

  return r;
}

/** Trạng thái hiển thị cho học sinh: KHÔNG chứa đáp án trừ khi giáo viên đã công bố. */
export async function studentState(ctx: AppContext, p: ParticipantCtx) {
  const [qs, rs, sl] = await Promise.all([
    ctx.db.query<SqRow>('SELECT * FROM session_questions WHERE session_id = $1 ORDER BY seq', [p.session_id]),
    ctx.db.query<RespRow>('SELECT * FROM responses WHERE participant_id = $1', [p.id]),
    p.current_slide === null
      ? Promise.resolve(null)
      : ctx.db.query<{ slide: Slide | null; total: number; theme: 'light' | 'navy' | null }>(
          'SELECT slides -> $2::int AS slide, jsonb_array_length(slides) AS total, slide_theme AS theme FROM live_sessions WHERE id = $1',
          [p.session_id, p.current_slide],
        ),
  ]);
  const slideRow = sl?.rows[0] ?? null;
  const mine = new Map(rs.rows.map((x) => [x.session_question_id, x]));
  const cur = qs.rows.find((q) => q.id === p.current_question_id) ?? null;
  const resultOf = (q: SqRow) => {
    const a = mine.get(q.id);
    const rv = revealItem(q.question, q.right_order ?? undefined);
    const survey = isSurvey(q.question);
    return { score: a ? num(a.score) : 0, maxScore: Number(q.points), isCorrect: survey ? null : a ? a.is_correct : false, answered: !!a, correctAnswer: rv.text, explanation: rv.explanation, survey };
  };
  let summary = null;
  if (p.status === 'ended') {
    const opened = qs.rows.filter((q) => q.opened_at && !isSurvey(q.question));
    const pending = opened.filter((q) => mine.has(q.id) && mine.get(q.id)!.score === null).length;
    summary = {
      score: Math.round(opened.reduce((s, q) => s + Number(mine.get(q.id)?.score ?? 0), 0) * 1000) / 1000,
      maxScore: opened.reduce((s, q) => s + Number(q.points), 0),
      answered: opened.filter((q) => mine.has(q.id)).length,
      questions: opened.length,
      pendingManual: pending,
    };
  }
  return {
    session: { title: p.title, status: p.status },
    me: { id: p.id, displayName: p.display_name },
    total: qs.rows.length,
    slides: slideRow && slideRow.slide
      ? { current: p.current_slide!, max: p.max_slide ?? p.current_slide!, total: Number(slideRow.total), theme: slideRow.theme ?? 'light', slide: slideRow.slide }
      : null,
    question: cur
      ? {
          id: cur.id,
          seq: cur.seq,
          kind: isSurvey(cur.question) ? 'survey' : 'question',
          slideIndex: cur.slide_index,
          status: cur.status,
          revealed: cur.revealed,
          points: Number(cur.points),
          content: toStudentItem(cur.question, cur.right_order ?? undefined),
          myAnswer: mine.get(cur.id)?.answer ?? null,
          result: cur.revealed ? resultOf(cur) : null,
        }
      : null,
    summary,
  };
}
