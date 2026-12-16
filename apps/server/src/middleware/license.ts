import type { RequestHandler } from 'express';
import type { AppContext } from '../lib/context.js';
import { forbidden } from '../lib/errors.js';

/** Chức năng trực tuyến trả phí (AI...) yêu cầu giáo viên có bản quyền đang hiệu lực. Super Admin được miễn. */
export function requireActiveLicense(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    if (req.user?.role === 'super_admin') return next();
    ctx.db
      .query("SELECT 1 FROM licenses WHERE owner_user_id = $1 AND status = 'active' AND expires_at > now() LIMIT 1", [req.user!.id])
      .then((r) => (r.rowCount ? next() : next(forbidden('Cần bản quyền còn hiệu lực để dùng chức năng này.', 'license_required'))))
      .catch(next);
  };
}
