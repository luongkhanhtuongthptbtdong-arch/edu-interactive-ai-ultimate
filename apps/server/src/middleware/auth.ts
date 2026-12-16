import type { RequestHandler } from 'express';
import type { UserRole } from '@edu/shared';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { AppContext } from '../lib/context.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: string; role: UserRole };
    }
  }
}

/** Xác thực access token và kiểm tra tài khoản còn hoạt động (để khóa tài khoản có hiệu lực ngay). */
export function requireAuth(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return next(unauthorized());
    ctx.tokens
      .verifyAccess(h.slice(7))
      .then(async (claims) => {
        const r = await ctx.db.query<{ status: string; role: UserRole }>('SELECT status, role FROM users WHERE id = $1', [claims.sub]);
        const u = r.rows[0];
        if (!u || u.status !== 'active') return next(unauthorized('Tài khoản đã bị khóa hoặc không tồn tại.', 'account_disabled'));
        req.user = { id: claims.sub, role: u.role };
        next();
      })
      .catch(() => next(unauthorized()));
  };
}

export const requireRole =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
