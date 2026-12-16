import os from 'node:os';
import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  appVersionSchema,
  createLicenseSchema,
  extendLicenseSchema,
  paginationSchema,
  setLicenseStatusSchema,
  updateLicensePolicySchema,
  userStatusSchema,
} from '@edu/shared';
import { withTransaction } from '@edu/database';
import { generateLicenseKey, hashLicenseKey, licenseKeyHint } from '@edu/license';
import { ah, badRequest, conflict, forbidden, notFound, parse } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import type { AppContext } from '../lib/context.js';
import { toPublicUser, type UserRow } from '../lib/users.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { licenseToJson, type LicenseRow, type LicenseService } from '../services/license-service.js';

const uuid = z.string().uuid('ID không hợp lệ');
const licenseFilter = paginationSchema.extend({
  status: z.enum(['active', 'suspended', 'revoked', 'expired', 'unused']).optional(),
  plan: z.enum(['trial', 'standard', 'pro']).optional(),
});

export function adminRouter(ctx: AppContext, service: LicenseService) {
  const r = Router();
  const { db } = ctx;
  r.use(requireAuth(ctx), requireRole('super_admin'));
  const actor = (req: Request) => ({ actorId: req.user!.id, ip: req.ip });

  // ---------- Bản quyền ----------
  r.post(
    '/licenses',
    ah(async (req, res) => {
      const input = parse(createLicenseSchema, req.body);
      const created = await withTransaction(db, async (c) => {
        const out: { key: string; license: ReturnType<typeof licenseToJson> }[] = [];
        for (let i = 0; i < input.quantity; i++) {
          const key = generateLicenseKey();
          const ins = await c.query<LicenseRow>(
            `INSERT INTO licenses (key_hash, key_hint, plan, duration_days, max_devices, note, activate_before, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
            [hashLicenseKey(key), licenseKeyHint(key), input.plan, input.durationDays, input.maxDevices, input.note ?? null, input.activateBefore ?? null, req.user!.id],
          );
          out.push({ key, license: licenseToJson(ins.rows[0]!) });
        }
        await audit(c, {
          ...actor(req), action: 'license.create', targetType: 'license',
          detail: { plan: input.plan, durationDays: input.durationDays, maxDevices: input.maxDevices, quantity: input.quantity, ids: out.map((o) => o.license.id) },
        });
        return out;
      });
      // Mã gốc CHỈ được trả về một lần tại thời điểm tạo; máy chủ chỉ lưu hash.
      res.status(201).json({ created });
    }),
  );

  r.get(
    '/licenses',
    ah(async (req, res) => {
      const f = parse(licenseFilter, req.query);
      const where: string[] = [];
      const params: unknown[] = [];
      const p = (v: unknown) => (params.push(v), `$${params.length}`);
      if (f.plan) where.push(`l.plan = ${p(f.plan)}`);
      if (f.status === 'expired') where.push('l.expires_at <= now()');
      else if (f.status === 'unused') where.push('l.activated_at IS NULL');
      else if (f.status) where.push(`l.status = ${p(f.status)}`);
      if (f.q) where.push(`(l.key_hint ILIKE ${p(`%${f.q}%`)} OR l.note ILIKE ${p(`%${f.q}%`)} OR u.email ILIKE ${p(`%${f.q}%`)})`);
      const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = await db.query<{ n: string }>(`SELECT count(*) n FROM licenses l LEFT JOIN users u ON u.id = l.owner_user_id ${w}`, params);
      const rows = await db.query<LicenseRow & { owner_email: string | null; active_devices: string }>(
        `SELECT l.*, u.email AS owner_email,
           (SELECT count(*) FROM license_devices d WHERE d.license_id = l.id AND d.status = 'active') AS active_devices
         FROM licenses l LEFT JOIN users u ON u.id = l.owner_user_id ${w}
         ORDER BY l.created_at DESC LIMIT ${p(f.pageSize)} OFFSET ${p((f.page - 1) * f.pageSize)}`,
        params,
      );
      res.json({
        total: Number(total.rows[0]!.n),
        page: f.page,
        pageSize: f.pageSize,
        items: rows.rows.map((l) => ({ ...licenseToJson(l), ownerEmail: l.owner_email, activeDevices: Number(l.active_devices) })),
      });
    }),
  );

  r.get(
    '/licenses/:id',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const l = await service.get(id);
      const [devices, leases, owner, events] = await Promise.all([
        db.query('SELECT id, fingerprint, name, platform, app_version, status, first_activated_at, last_seen_at, released_at FROM license_devices WHERE license_id = $1 ORDER BY first_activated_at', [id]),
        db.query('SELECT id, device_id, issued_at, expires_at FROM license_leases WHERE license_id = $1 ORDER BY issued_at DESC LIMIT 20', [id]),
        l.owner_user_id ? db.query<UserRow>('SELECT * FROM users WHERE id = $1', [l.owner_user_id]) : Promise.resolve(null),
        db.query('SELECT id, kind, detail, created_at, device_id FROM usage_events WHERE license_id = $1 ORDER BY created_at DESC LIMIT 50', [id]),
      ]);
      res.json({
        license: licenseToJson(l),
        owner: owner?.rows[0] ? toPublicUser(owner.rows[0]) : null,
        devices: devices.rows,
        leases: leases.rows,
        usage: events.rows,
      });
    }),
  );

  r.post(
    '/licenses/:id/extend',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const input = parse(extendLicenseSchema, req.body);
      const upd = await withTransaction(db, async (c) => {
        // Đã kích hoạt: cộng thêm vào ngày hết hạn (nếu đã hết hạn thì tính từ hiện tại). Chưa kích hoạt: tăng thời hạn.
        const u = await c.query<LicenseRow>(
          `UPDATE licenses SET
             expires_at = CASE WHEN activated_at IS NULL THEN NULL ELSE GREATEST(expires_at, now()) + make_interval(days => $2) END,
             duration_days = CASE WHEN activated_at IS NULL THEN duration_days + $2 ELSE duration_days END,
             updated_at = now()
           WHERE id = $1 RETURNING *`,
          [id, input.days],
        );
        if (!u.rows[0]) throw notFound('Không tìm thấy mã bản quyền.');
        await audit(c, { ...actor(req), action: 'license.extend', targetType: 'license', targetId: id, detail: { days: input.days, reason: input.reason, newExpiresAt: u.rows[0].expires_at } });
        return u.rows[0];
      });
      res.json({ license: licenseToJson(upd) });
    }),
  );

  r.post(
    '/licenses/:id/status',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const input = parse(setLicenseStatusSchema, req.body);
      const upd = await withTransaction(db, async (c) => {
        const cur = await c.query<LicenseRow>('SELECT * FROM licenses WHERE id = $1 FOR UPDATE', [id]);
        if (!cur.rows[0]) throw notFound('Không tìm thấy mã bản quyền.');
        if (cur.rows[0].status === 'revoked' && input.status !== 'revoked') throw conflict('license_revoked', 'Mã đã thu hồi không thể kích hoạt lại. Hãy tạo mã mới.');
        const u = await c.query<LicenseRow>('UPDATE licenses SET status = $2, status_reason = $3, updated_at = now() WHERE id = $1 RETURNING *', [id, input.status, input.reason ?? null]);
        await audit(c, { ...actor(req), action: `license.status.${input.status}`, targetType: 'license', targetId: id, detail: { from: cur.rows[0].status, reason: input.reason } });
        return u.rows[0]!;
      });
      res.json({ license: licenseToJson(upd) });
    }),
  );

  r.post(
    '/licenses/:id/policy',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const input = parse(updateLicensePolicySchema, req.body);
      const upd = await withTransaction(db, async (c) => {
        const u = await c.query<LicenseRow>('UPDATE licenses SET max_devices = $2, updated_at = now() WHERE id = $1 RETURNING *', [id, input.maxDevices]);
        if (!u.rows[0]) throw notFound('Không tìm thấy mã bản quyền.');
        await audit(c, { ...actor(req), action: 'license.policy', targetType: 'license', targetId: id, detail: input });
        return u.rows[0];
      });
      res.json({ license: licenseToJson(upd) });
    }),
  );

  /** Chuyển thiết bị: gỡ (release) để giải phóng chỗ, hoặc chặn (block) thiết bị. */
  r.post(
    '/licenses/:id/devices/:deviceId/:action',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const deviceId = parse(uuid, req.params.deviceId);
      const action = parse(z.enum(['release', 'block', 'unblock']), req.params.action);
      const status = action === 'block' ? 'blocked' : 'released';
      await withTransaction(db, async (c) => {
        const u = await c.query(
          `UPDATE license_devices SET status = $3, released_at = CASE WHEN $3 = 'released' THEN now() ELSE released_at END
           WHERE id = $1 AND license_id = $2 RETURNING id`,
          [deviceId, id, status],
        );
        if (!u.rowCount) throw notFound('Không tìm thấy thiết bị.');
        await audit(c, { ...actor(req), action: `device.${action}`, targetType: 'license_device', targetId: deviceId, detail: { licenseId: id } });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- Người dùng ----------
  r.get(
    '/users',
    ah(async (req, res) => {
      const f = parse(paginationSchema, req.query);
      const params: unknown[] = [];
      let w = '';
      if (f.q) {
        params.push(`%${f.q}%`);
        w = 'WHERE u.email ILIKE $1 OR u.full_name ILIKE $1 OR u.school ILIKE $1';
      }
      const total = await db.query<{ n: string }>(`SELECT count(*) n FROM users u ${w}`, params);
      params.push(f.pageSize, (f.page - 1) * f.pageSize);
      const rows = await db.query<UserRow & { license_count: string }>(
        `SELECT u.*, (SELECT count(*) FROM licenses l WHERE l.owner_user_id = u.id) license_count FROM users u ${w}
         ORDER BY u.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      res.json({
        total: Number(total.rows[0]!.n),
        items: rows.rows.map((u) => ({ ...toPublicUser(u), lastLoginAt: u.last_login_at?.toISOString() ?? null, licenseCount: Number(u.license_count) })),
      });
    }),
  );

  r.post(
    '/users/:id/status',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      const input = parse(userStatusSchema, req.body);
      await withTransaction(db, async (c) => {
        const u = await c.query<UserRow>('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
        if (!u.rows[0]) throw notFound('Không tìm thấy người dùng.');
        if (u.rows[0].role === 'super_admin') throw forbidden('Không thể khóa tài khoản Super Admin.');
        await c.query('UPDATE users SET status = $2, updated_at = now() WHERE id = $1', [id, input.status]);
        if (input.status === 'disabled') await c.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        await audit(c, { ...actor(req), action: `user.${input.status}`, targetType: 'user', targetId: id });
      });
      res.json({ ok: true });
    }),
  );

  // ---------- Nhật ký ----------
  const logQuery = paginationSchema.extend({ userId: uuid.optional() });
  r.get(
    '/login-events',
    ah(async (req, res) => {
      const f = parse(logQuery, req.query);
      const rows = await db.query(
        `SELECT id, user_id, email, ip, user_agent, success, reason, created_at FROM login_events
         WHERE ($1::uuid IS NULL OR user_id = $1) ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [f.userId ?? null, f.pageSize, (f.page - 1) * f.pageSize],
      );
      res.json({ items: rows.rows });
    }),
  );
  r.get(
    '/usage-events',
    ah(async (req, res) => {
      const f = parse(logQuery, req.query);
      const rows = await db.query(
        `SELECT e.id, e.user_id, u.email, e.license_id, e.device_id, e.kind, e.detail, e.created_at FROM usage_events e
         LEFT JOIN users u ON u.id = e.user_id WHERE ($1::uuid IS NULL OR e.user_id = $1) ORDER BY e.created_at DESC LIMIT $2 OFFSET $3`,
        [f.userId ?? null, f.pageSize, (f.page - 1) * f.pageSize],
      );
      res.json({ items: rows.rows });
    }),
  );
  r.get(
    '/audit-logs',
    ah(async (req, res) => {
      const f = parse(paginationSchema, req.query);
      const rows = await db.query(
        `SELECT a.id, a.actor_user_id, u.email AS actor_email, a.action, a.target_type, a.target_id, a.detail, a.ip, a.created_at
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`,
        [f.pageSize, (f.page - 1) * f.pageSize],
      );
      res.json({ items: rows.rows });
    }),
  );

  // ---------- Phiên bản phần mềm ----------
  r.get(
    '/versions',
    ah(async (_req, res) => {
      const rows = await db.query('SELECT * FROM app_versions ORDER BY published_at DESC');
      res.json({ items: rows.rows });
    }),
  );
  r.post(
    '/versions',
    ah(async (req, res) => {
      const input = parse(appVersionSchema, req.body);
      try {
        const row = await withTransaction(db, async (c) => {
          const ins = await c.query(
            'INSERT INTO app_versions (version, channel, release_notes, download_url, min_supported, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
            [input.version, input.channel, input.releaseNotes, input.downloadUrl ?? null, input.minSupported, req.user!.id],
          );
          await audit(c, { ...actor(req), action: 'version.publish', targetType: 'app_version', targetId: ins.rows[0].id, detail: { version: input.version, channel: input.channel } });
          return ins.rows[0];
        });
        res.status(201).json({ version: row });
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw conflict('version_exists', 'Phiên bản đã tồn tại.');
        throw e;
      }
    }),
  );
  r.delete(
    '/versions/:id',
    ah(async (req, res) => {
      const id = parse(uuid, req.params.id);
      await withTransaction(db, async (c) => {
        const d = await c.query('DELETE FROM app_versions WHERE id = $1 RETURNING version', [id]);
        if (!d.rowCount) throw notFound();
        await audit(c, { ...actor(req), action: 'version.delete', targetType: 'app_version', targetId: id, detail: { version: d.rows[0].version } });
      });
      res.status(204).end();
    }),
  );

  // ---------- Trạng thái máy chủ ----------
  r.get(
    '/status',
    ah(async (_req, res) => {
      const t0 = Date.now();
      await db.query('SELECT 1');
      const dbLatencyMs = Date.now() - t0;
      const counts = await db.query<Record<string, string>>(`SELECT
        (SELECT count(*) FROM users) users,
        (SELECT count(*) FROM licenses) licenses,
        (SELECT count(*) FROM licenses WHERE status = 'active' AND expires_at > now()) active_licenses,
        (SELECT count(*) FROM license_devices WHERE status = 'active') active_devices,
        (SELECT count(*) FROM login_events WHERE created_at > now() - interval '24 hours') logins_24h,
        (SELECT count(*) FROM login_events WHERE created_at > now() - interval '24 hours' AND NOT success) failed_logins_24h`);
      const mem = process.memoryUsage();
      res.json({
        ok: true,
        startedAt: ctx.startedAt.toISOString(),
        uptimeSec: Math.round(process.uptime()),
        node: process.version,
        dbLatencyMs,
        memory: { rssMb: Math.round(mem.rss / 1048576), heapUsedMb: Math.round(mem.heapUsed / 1048576) },
        host: { loadAvg: os.loadavg(), freeMemMb: Math.round(os.freemem() / 1048576), totalMemMb: Math.round(os.totalmem() / 1048576) },
        licenseKeyId: ctx.signer.keyId,
        offlineGraceDays: ctx.config.LICENSE_OFFLINE_GRACE_DAYS,
        counts: Object.fromEntries(Object.entries(counts.rows[0]!).map(([k, v]) => [k, Number(v)])),
      });
    }),
  );

  r.use((_req, _res, next) => next(badRequest('unknown_admin_route', 'API quản trị không tồn tại.')));
  return r;
}
