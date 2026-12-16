import type { Db, DbClient } from '@edu/database';

export async function audit(
  db: Db | DbClient,
  e: { actorId: string | null; action: string; targetType?: string; targetId?: string; detail?: Record<string, unknown>; ip?: string },
) {
  await db.query(
    'INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, detail, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [e.actorId, e.action, e.targetType ?? null, e.targetId ?? null, JSON.stringify(e.detail ?? {}), e.ip ?? null],
  );
}

export async function usage(
  db: Db | DbClient,
  e: { userId: string | null; licenseId?: string | null; deviceId?: string | null; kind: string; detail?: Record<string, unknown> },
) {
  await db.query('INSERT INTO usage_events (user_id, license_id, device_id, kind, detail) VALUES ($1,$2,$3,$4,$5)', [
    e.userId,
    e.licenseId ?? null,
    e.deviceId ?? null,
    e.kind,
    JSON.stringify(e.detail ?? {}),
  ]);
}
