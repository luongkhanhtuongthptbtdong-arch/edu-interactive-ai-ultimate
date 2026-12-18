import type { RequestHandler } from 'express';
import type { AppContext } from '../lib/context.js';
import { forbidden } from '../lib/errors.js';

/**
 * Chức năng trực tuyến trả phí (AI...) yêu cầu giáo viên có bản quyền đang hiệu lực. Super Admin được miễn.
 * Chế độ lớp học trên máy này (LOCAL_MODE): máy chủ chỉ nghe trong ứng dụng của giáo viên, và ứng dụng chỉ khởi động
 * máy chủ sau khi đã kiểm tra mã kích hoạt (chữ ký Ed25519) — nên không kiểm tra lại ở đây.
 */
export function requireActiveLicense(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    if (ctx.config.LOCAL_MODE || req.user?.role === 'super_admin') return next();
    ctx.db
      .query("SELECT 1 FROM licenses WHERE owner_user_id = $1 AND status = 'active' AND expires_at > now() LIMIT 1", [req.user!.id])
      .then((r) => (r.rowCount ? next() : next(forbidden('Cần bản quyền còn hiệu lực để dùng chức năng này.', 'license_required'))))
      .catch(next);
  };
}
