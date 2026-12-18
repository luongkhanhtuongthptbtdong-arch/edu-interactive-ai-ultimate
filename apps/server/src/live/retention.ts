import type { AppContext } from '../lib/context.js';
import { logger } from '../lib/logger.js';

/**
 * Chính sách lưu trữ dữ liệu học sinh (xem docs/DATA_POLICY.md):
 * 1. Phiên mở quá LIVE_SESSION_MAX_HOURS giờ => tự kết thúc.
 * 2. Phiên đã kết thúc quá STUDENT_DATA_RETENTION_DAYS ngày => xóa vĩnh viễn (kèm người tham gia, bài làm).
 */
export async function runRetention(ctx: AppContext) {
  const ended = await ctx.db.query<{ id: string }>(
    `UPDATE live_sessions SET status = 'ended', ended_at = now()
      WHERE status = 'open' AND created_at < now() - make_interval(hours => $1) RETURNING id`,
    [ctx.config.LIVE_SESSION_MAX_HOURS],
  );
  for (const s of ended.rows) ctx.live.emit({ sessionId: s.id, kind: 'ended', audience: 'all' });
  const purged = await ctx.db.query(
    `DELETE FROM live_sessions WHERE status = 'ended' AND ended_at < now() - make_interval(days => $1)`,
    [ctx.config.STUDENT_DATA_RETENTION_DAYS],
  );
  if (ended.rowCount || purged.rowCount) {
    logger.info('retention_run', { autoEnded: ended.rowCount ?? 0, purgedSessions: purged.rowCount ?? 0 });
    if (purged.rowCount) {
      await ctx.db.query(
        "INSERT INTO audit_logs (actor_user_id, action, target_type, detail) VALUES (NULL, 'retention.purge', 'live_session', $1)",
        [JSON.stringify({ sessions: purged.rowCount, retentionDays: ctx.config.STUDENT_DATA_RETENTION_DAYS })],
      );
    }
  }
  return { autoEnded: ended.rowCount ?? 0, purged: purged.rowCount ?? 0 };
}

export function startRetentionJob(ctx: AppContext, everyMs = 6 * 3600_000) {
  const run = () => runRetention(ctx).catch((err) => logger.error('retention_failed', { err: String(err) }));
  void run();
  const t = setInterval(run, everyMs);
  t.unref();
  return () => clearInterval(t);
}
