import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginSchema, refreshSchema, registerSchema, type AuthResponse } from '@edu/shared';
import { withTransaction } from '@edu/database';
import { ah, conflict, forbidden, HttpError, parse, unauthorized } from '../lib/errors.js';
import { dummyHash, hashPassword, verifyPassword } from '../lib/password.js';
import { hashToken } from '../lib/tokens.js';
import { toPublicUser, type UserRow } from '../lib/users.js';
import type { AppContext } from '../lib/context.js';
import { requireAuth } from '../middleware/auth.js';

const clientIp = (req: Request) => req.ip ?? 'unknown';

export function authRouter(ctx: AppContext) {
  const r = Router();
  const { db, tokens, config } = ctx;

  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: config.NODE_ENV === 'test' ? 1000 : 50,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' } },
  });

  async function issueTokens(user: UserRow, req: Request, familyId: string = randomUUID()): Promise<AuthResponse> {
    const access = await tokens.signAccess({ sub: user.id, role: user.role });
    const refresh = tokens.newRefreshToken();
    await db.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [user.id, refresh.hash, familyId, refresh.expiresAt, req.get('user-agent')?.slice(0, 300) ?? null, clientIp(req)],
    );
    return {
      user: toPublicUser(user),
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    };
  }

  /** Chống brute force: khóa tạm theo email và theo IP sau N lần sai. */
  async function checkThrottle(keys: string[]) {
    const res = await db.query<{ locked_until: Date }>(
      'SELECT locked_until FROM login_throttle WHERE key = ANY($1) AND locked_until > now() ORDER BY locked_until DESC LIMIT 1',
      [keys],
    );
    const row = res.rows[0];
    if (row) {
      const mins = Math.ceil((row.locked_until.getTime() - Date.now()) / 60_000);
      throw new HttpError(429, 'login_locked', `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${mins} phút.`);
    }
  }
  async function recordFailure(keys: string[]) {
    for (const key of keys) {
      // IP được phép nhiều lần sai hơn email (nhiều giáo viên dùng chung mạng trường).
      const limit = key.startsWith('ip:') ? config.LOGIN_MAX_FAILURES * 4 : config.LOGIN_MAX_FAILURES;
      await db.query(
        `INSERT INTO login_throttle (key, failures, first_failure_at) VALUES ($1, 1, now())
         ON CONFLICT (key) DO UPDATE SET
           failures = CASE WHEN login_throttle.first_failure_at < now() - interval '1 hour' THEN 1 ELSE login_throttle.failures + 1 END,
           first_failure_at = CASE WHEN login_throttle.first_failure_at < now() - interval '1 hour' THEN now() ELSE login_throttle.first_failure_at END,
           locked_until = CASE WHEN login_throttle.first_failure_at >= now() - interval '1 hour' AND login_throttle.failures + 1 >= $2
                               THEN now() + make_interval(mins => $3) ELSE login_throttle.locked_until END`,
        [key, limit, config.LOGIN_LOCK_MINUTES],
      );
    }
  }

  r.post(
    '/register',
    authLimiter,
    ah(async (req, res) => {
      if (!config.ALLOW_SELF_REGISTRATION) throw forbidden('Máy chủ đã tắt chức năng tự đăng ký. Liên hệ chủ sở hữu.', 'registration_disabled');
      const input = parse(registerSchema, req.body);
      const hash = await hashPassword(input.password);
      let user: UserRow;
      try {
        const ins = await db.query<UserRow>(
          `INSERT INTO users (email, password_hash, full_name, school, role) VALUES ($1,$2,$3,$4,'teacher') RETURNING *`,
          [input.email, hash, input.fullName, input.school ?? null],
        );
        user = ins.rows[0]!;
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw conflict('email_taken', 'Email đã được sử dụng.');
        throw e;
      }
      res.status(201).json(await issueTokens(user, req));
    }),
  );

  r.post(
    '/login',
    authLimiter,
    ah(async (req, res) => {
      const input = parse(loginSchema, req.body);
      const keys = [`email:${input.email}`, `ip:${clientIp(req)}`];
      await checkThrottle(keys);
      const found = await db.query<UserRow>('SELECT * FROM users WHERE lower(email) = $1', [input.email]);
      const user = found.rows[0];
      const ok = user ? await verifyPassword(user.password_hash, input.password) : (await verifyPassword(await dummyHash(), input.password), false);
      const logEvent = (success: boolean, reason: string | null) =>
        db.query('INSERT INTO login_events (user_id, email, ip, user_agent, success, reason) VALUES ($1,$2,$3,$4,$5,$6)', [
          user?.id ?? null, input.email, clientIp(req), req.get('user-agent')?.slice(0, 300) ?? null, success, reason,
        ]);
      if (!user || !ok) {
        await recordFailure(keys);
        await logEvent(false, 'bad_credentials');
        throw unauthorized('Email hoặc mật khẩu không đúng.', 'bad_credentials');
      }
      if (user.status !== 'active') {
        await logEvent(false, 'account_disabled');
        throw forbidden('Tài khoản đã bị khóa. Liên hệ chủ sở hữu phần mềm.', 'account_disabled');
      }
      await db.query('DELETE FROM login_throttle WHERE key = $1', [keys[0]]);
      await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
      await logEvent(true, null);
      res.json(await issueTokens(user, req));
    }),
  );

  /**
   * Chế độ máy này: PowerPoint Add-in đổi mã ghép nối 6 số (hiện trong ứng dụng giáo viên) lấy phiên đăng nhập của
   * tài khoản giáo viên trên máy. Không có ở máy chủ trường (trả 404).
   */
  r.post(
    '/pair',
    authLimiter,
    ah(async (req, res) => {
      const p = ctx.pairing;
      if (!config.LOCAL_MODE || !p) throw new HttpError(404, 'not_found', 'Máy chủ này không dùng mã ghép nối. Hãy đăng nhập bằng email và mật khẩu.');
      const code = String((req.body as { code?: unknown } | undefined)?.code ?? '').replace(/\s/g, '');
      const r0 = p.store.consume(code);
      if (r0 !== 'ok')
        throw unauthorized(
          r0 === 'none' ? 'Mã ghép nối đã hết hạn hoặc chưa được tạo. Trong ứng dụng EDU, bấm "Lấy mã ghép nối" để có mã mới.' : 'Mã ghép nối không đúng.',
          r0 === 'none' ? 'pairing_expired' : 'pairing_invalid',
        );
      const user = (await db.query<UserRow>('SELECT * FROM users WHERE lower(email) = lower($1)', [p.teacherEmail])).rows[0];
      if (!user || user.status !== 'active') throw forbidden('Chưa có tài khoản giáo viên trên máy này. Hãy mở ứng dụng EDU trước.', 'no_teacher');
      await db.query('INSERT INTO login_events (user_id, email, ip, user_agent, success, reason) VALUES ($1,$2,$3,$4,true,$5)', [
        user.id, user.email, clientIp(req), req.get('user-agent')?.slice(0, 300) ?? null, 'pairing_code',
      ]);
      res.json(await issueTokens(user, req));
    }),
  );

  /** Xoay vòng refresh token; dùng lại token cũ => thu hồi cả họ token (phát hiện bị đánh cắp). */
  r.post(
    '/refresh',
    authLimiter,
    ah(async (req, res) => {
      const { refreshToken } = parse(refreshSchema, req.body);
      const out = await withTransaction(db, async (c) => {
        const found = await c.query<{ id: string; user_id: string; family_id: string; expires_at: Date; revoked_at: Date | null }>(
          'SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
          [hashToken(refreshToken)],
        );
        const t = found.rows[0];
        if (!t) throw unauthorized('Phiên đăng nhập không hợp lệ.', 'invalid_refresh');
        if (t.revoked_at) {
          await c.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [t.family_id]);
          return { reuse: true as const };
        }
        if (t.expires_at.getTime() <= Date.now()) throw unauthorized('Phiên đăng nhập đã hết hạn.', 'refresh_expired');
        await c.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [t.id]);
        const u = await c.query<UserRow>('SELECT * FROM users WHERE id = $1', [t.user_id]);
        return { reuse: false as const, user: u.rows[0], familyId: t.family_id };
      });
      if (out.reuse) throw unauthorized('Phiên đăng nhập đã bị thu hồi.', 'refresh_reused');
      if (!out.user || out.user.status !== 'active') throw forbidden('Tài khoản đã bị khóa.', 'account_disabled');
      res.json(await issueTokens(out.user, req, out.familyId));
    }),
  );

  r.post(
    '/logout',
    ah(async (req, res) => {
      const body = refreshSchema.safeParse(req.body);
      if (body.success) await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(body.data.refreshToken)]);
      res.status(204).end();
    }),
  );

  r.get(
    '/me',
    requireAuth(ctx),
    ah(async (req, res) => {
      const u = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [req.user!.id]);
      res.json({ user: toPublicUser(u.rows[0]!) });
    }),
  );

  return r;
}
