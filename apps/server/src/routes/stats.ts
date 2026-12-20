import { Router } from 'express';
import { z } from 'zod';
import { QUESTION_LEVELS, QUESTION_TYPES, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import { ah, parse } from '../lib/errors.js';
import type { AppContext } from '../lib/context.js';
import { requireAuth } from '../middleware/auth.js';
import { requireActiveLicense } from '../middleware/license.js';
import { ownClass } from './classes.js';

/**
 * Quy ước tính điểm thống kê:
 * - Chỉ tính các câu đã được mở trong phiên (câu chưa mở không tính).
 * - Câu đã mở mà học sinh không nộp: 0 điểm.
 * - Câu tự luận chưa chấm: không tính vào cả điểm đạt lẫn điểm tối đa (đếm riêng "chờ chấm").
 */
interface Row {
  session_id: string; session_title: string; created_at: Date; participant_id: string; student_id: string | null;
  question_id: string; points: string; level: QuestionLevel; type: QuestionType;
  answered: boolean; score: string | null; is_correct: boolean | null;
}

interface Agg { score: number; max: number; answered: number; correct: number; total: number; pending: number }
const empty = (): Agg => ({ score: 0, max: 0, answered: 0, correct: 0, total: 0, pending: 0 });
function add(a: Agg, r: Row) {
  a.total++;
  if (r.answered) a.answered++;
  if (r.is_correct) a.correct++;
  if (r.answered && r.score === null) {
    a.pending++;
    return;
  }
  a.score += Number(r.score ?? 0);
  a.max += Number(r.points);
}
const pct = (a: Agg) => (a.max > 0 ? Math.round((a.score / a.max) * 1000) / 10 : null);
const out = (a: Agg) => ({
  score: Math.round(a.score * 1000) / 1000, maxScore: Math.round(a.max * 1000) / 1000, percent: pct(a),
  answered: a.answered, correct: a.correct, total: a.total, pendingManual: a.pending,
});

const ROWS_SQL = `
  SELECT s.id AS session_id, s.title AS session_title, s.created_at, p.id AS participant_id, p.student_id,
         q.id AS question_id, q.points, q.question->>'level' AS level, q.question->>'type' AS type,
         (r.id IS NOT NULL) AS answered, r.score, r.is_correct
    FROM live_sessions s
    JOIN participants p ON p.session_id = s.id
    JOIN session_questions q ON q.session_id = s.id AND q.opened_at IS NOT NULL AND q.question->>'type' NOT IN ('poll', 'word_cloud', 'open_text')
    LEFT JOIN responses r ON r.session_question_id = q.id AND r.participant_id = p.id`;

function breakdown(rows: Row[]) {
  const byLevel = new Map<string, Agg>();
  const byType = new Map<string, Agg>();
  for (const r of rows) {
    add(byLevel.get(r.level) ?? byLevel.set(r.level, empty()).get(r.level)!, r);
    add(byType.get(r.type) ?? byType.set(r.type, empty()).get(r.type)!, r);
  }
  return {
    levels: QUESTION_LEVELS.filter((l) => byLevel.has(l)).map((l) => ({ level: l, ...out(byLevel.get(l)!) })),
    types: QUESTION_TYPES.filter((t) => byType.has(t)).map((t) => ({ type: t, ...out(byType.get(t)!) })),
  };
}

function sessionsOf(rows: Row[]) {
  const m = new Map<string, { id: string; title: string; createdAt: string; participants: Set<string>; agg: Agg }>();
  for (const r of rows) {
    let s = m.get(r.session_id);
    if (!s) m.set(r.session_id, (s = { id: r.session_id, title: r.session_title, createdAt: r.created_at.toISOString(), participants: new Set(), agg: empty() }));
    s.participants.add(r.participant_id);
    add(s.agg, r);
  }
  return [...m.values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((s) => ({ id: s.id, title: s.title, createdAt: s.createdAt, participants: s.participants.size, ...out(s.agg) }));
}

export function statsRouter(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth(ctx), requireActiveLicense(ctx));

  /** Tổng quan của giáo viên. */
  r.get(
    '/overview',
    ah(async (req, res) => {
      const uid = req.user!.id;
      const [counts, rows] = await Promise.all([
        ctx.db.query<{ classes: string; students: string; sessions: string; participants: string; responses: string }>(
          `SELECT (SELECT count(*) FROM classes WHERE teacher_id = $1) AS classes,
                  (SELECT count(*) FROM students st JOIN classes c ON c.id = st.class_id WHERE c.teacher_id = $1) AS students,
                  (SELECT count(*) FROM live_sessions WHERE teacher_id = $1) AS sessions,
                  (SELECT count(*) FROM participants p JOIN live_sessions s ON s.id = p.session_id WHERE s.teacher_id = $1) AS participants,
                  (SELECT count(*) FROM responses r JOIN participants p ON p.id = r.participant_id JOIN live_sessions s ON s.id = p.session_id WHERE s.teacher_id = $1) AS responses`,
          [uid],
        ),
        ctx.db.query<Row>(`${ROWS_SQL} WHERE s.teacher_id = $1 AND s.created_at > now() - interval '180 days'`, [uid]),
      ]);
      const c = counts.rows[0]!;
      res.json({
        counts: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Number(v)])),
        sessions: sessionsOf(rows.rows).slice(-30),
        ...breakdown(rows.rows),
      });
    }),
  );

  /** Thống kê theo lớp: từng học sinh, từng phiên, theo mức độ nhận thức và dạng câu. */
  r.get(
    '/classes/:id',
    ah(async (req, res) => {
      const { id } = parse(z.object({ id: z.uuid() }), req.params);
      const cls = await ownClass(ctx.db, req.user!.id, id);
      const [students, rows] = await Promise.all([
        ctx.db.query<{ id: string; full_name: string; student_code: string }>('SELECT id, full_name, student_code FROM students WHERE class_id = $1 ORDER BY created_at, full_name', [id]),
        ctx.db.query<Row>(`${ROWS_SQL} WHERE s.class_id = $1 AND s.teacher_id = $2`, [id, req.user!.id]),
      ]);
      const per = new Map<string, { agg: Agg; sessions: Set<string> }>();
      for (const r of rows.rows) {
        if (!r.student_id) continue;
        let x = per.get(r.student_id);
        if (!x) per.set(r.student_id, (x = { agg: empty(), sessions: new Set() }));
        x.sessions.add(r.session_id);
        add(x.agg, r);
      }
      const sessions = sessionsOf(rows.rows);
      res.json({
        class: { id, name: cls.name },
        sessions,
        students: students.rows.map((s) => {
          const x = per.get(s.id);
          return { id: s.id, fullName: s.full_name, studentCode: s.student_code, sessionsJoined: x?.sessions.size ?? 0, sessionsTotal: sessions.length, ...out(x?.agg ?? empty()) };
        }),
        ...breakdown(rows.rows),
      });
    }),
  );

  return r;
}
