import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type RequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { errorHandler, notFound } from './lib/errors.js';
import type { AppContext } from './lib/context.js';
import { authRouter } from './routes/auth.js';
import { licensesRouter } from './routes/licenses.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { LicenseService } from './services/license-service.js';
import { AiService } from './services/ai-service.js';
import { aiAdminRouter, aiRouter } from './routes/ai.js';
import { classesRouter } from './routes/classes.js';
import { liveStudentRouter, liveTeacherRouter } from './routes/live.js';
import { statsRouter } from './routes/stats.js';
import { mountAddin } from './routes/addin.js';

/** Thư mục build ứng dụng web học sinh: cấu hình STUDENT_WEB_DIR hoặc apps/student-web/dist cạnh máy chủ. */
export function resolveStudentWebDir(configured?: string): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = configured ? path.resolve(configured) : path.resolve(here, '../../student-web/dist');
  return existsSync(path.join(dir, 'index.html')) ? dir : null;
}

/** Thư mục build task pane PowerPoint: ADDIN_WEB_DIR hoặc apps/powerpoint-addin/dist cạnh máy chủ. */
export function resolveAddinDir(configured?: string): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = configured ? path.resolve(configured) : path.resolve(here, '../../powerpoint-addin/dist');
  return existsSync(path.join(dir, 'index.html')) ? dir : null;
}

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
/** API học sinh được mở cho mạng nội bộ; mọi API khác chỉ cho chính máy giáo viên. */
const STUDENT_API = /^\/api\/(play\/|health$)/;

/**
 * Chế độ lớp học trên máy này: điện thoại học sinh cùng mạng Wi-Fi chỉ được dùng trang /join, API /api/play và
 * WebSocket học sinh. Đăng nhập, quản lý lớp, AI, cấu hình... chỉ nhận yêu cầu từ chính laptop (127.0.0.1).
 */
const localOnlyGuard: RequestHandler = (req, res, next) => {
  if (!req.path.startsWith('/api/') || STUDENT_API.test(req.path) || LOOPBACK.test(req.socket.remoteAddress ?? '')) return next();
  res.status(403).json({ error: { code: 'teacher_only', message: 'Chức năng này chỉ dùng trên máy của giáo viên.' } });
};

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.config.TRUST_PROXY === 'true' ? true : ctx.config.TRUST_PROXY === 'false' ? false : ctx.config.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      // Ứng dụng Electron gửi Origin "null"/file:// hoặc không có Origin; trình duyệt chỉ được phép từ danh sách cấu hình.
      origin: (origin, cb) => cb(null, !origin || origin === 'null' || ctx.config.corsOrigins.includes(origin)),
      credentials: false,
    }),
  );
  if (ctx.config.LOCAL_MODE) app.use(localOnlyGuard);
  const json = express.json({ limit: '1mb' });
  // /api/ai/image-problem tự phân tích thân (tối đa 12 MB) sau bước xác thực, tránh nhận ảnh lớn từ người chưa đăng nhập.
  // Ảnh slide của bài trình chiếu kèm lớp học (base64, tối đa 6 MB/ảnh) cần giới hạn lớn hơn.
  const assetJson = express.json({ limit: '9mb' });
  const ASSET_PATH = /^\/api\/live\/sessions\/[0-9a-f-]{36}\/assets\/[^/]{1,200}$/;
  app.use((req, res, next) =>
    req.path === '/api/ai/image-problem' ? next() : ASSET_PATH.test(req.path) ? assetJson(req, res, next) : json(req, res, next),
  );
  app.use(
    '/api',
    rateLimit({
      // API học sinh có bộ giới hạn riêng (vào lớp: theo IP; làm bài: theo từng học sinh) vì cả trường thường chung một IP NAT.
      skip: (req) => req.path.startsWith('/play/'),
      // Nhiều giáo viên cùng trường chung một IP: yêu cầu có access token HỢP LỆ (đã kiểm chữ ký) được tính theo
      // tài khoản; token giả/hết hạn hoặc chưa đăng nhập thì tính theo IP, nên không thể lách bằng token bịa.
      keyGenerator: async (req) => {
        const h = req.headers.authorization;
        if (h?.startsWith('Bearer ')) {
          const claims = await ctx.tokens.verifyAccess(h.slice(7)).catch(() => null);
          if (claims) return `u:${claims.sub}`;
        }
        return `ip:${ipKeyGenerator(req.ip ?? '')}`;
      },
      windowMs: 60_000,
      limit: ctx.config.RATE_LIMIT_PER_MIN,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'rate_limited', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' } },
    }),
  );
  const licenses = new LicenseService(ctx.db, ctx.signer, ctx.config.LICENSE_OFFLINE_GRACE_DAYS);
  app.use('/api', publicRouter(ctx));
  app.use('/api/auth', authRouter(ctx));
  // Chế độ máy này không có Super Admin và không cấp/kiểm tra bản quyền qua máy chủ (ứng dụng tự kiểm tra mã kích hoạt).
  if (!ctx.config.LOCAL_MODE) app.use('/api/licenses', licensesRouter(ctx, licenses));
  const ai = new AiService(ctx);
  app.use('/api/ai', aiRouter(ctx, ai));
  app.use('/api/admin/ai', aiAdminRouter(ctx, ai));
  if (!ctx.config.LOCAL_MODE) app.use('/api/admin', adminRouter(ctx, licenses));
  app.use('/api/classes', classesRouter(ctx));
  app.use('/api/live', liveTeacherRouter(ctx));
  app.use('/api/play', liveStudentRouter(ctx));
  app.use('/api/stats', statsRouter(ctx));

  // Ứng dụng web học sinh (cùng origin với API => không cần CORS, WebSocket cùng máy chủ).
  const studentDir = resolveStudentWebDir(ctx.config.STUDENT_WEB_DIR);
  if (studentDir) {
    app.use('/join', (req, res, next) => {
      const host = req.get('host') ?? '';
      const wsHosts = /^[\w.-]+(:\d+)?$/.test(host) ? ` ws://${host} wss://${host}` : '';
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'${wsHosts}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      );
      res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      next();
    });
    app.use('/join', express.static(studentDir, { index: 'index.html', fallthrough: true }));
  } else {
    app.get(['/join', '/join/'], (_req, res) =>
      res.status(503).type('text/plain; charset=utf-8').send('Chưa cài ứng dụng web học sinh trên máy chủ: chạy "pnpm --filter @edu/student-web build" hoặc đặt STUDENT_WEB_DIR.'),
    );
  }
  // PowerPoint Add-in (task pane Office.js + manifest).
  mountAddin(app, ctx, resolveAddinDir(ctx.config.ADDIN_WEB_DIR));
  app.use((_req, _res, next) => next(notFound('Đường dẫn API không tồn tại.')));
  app.use(errorHandler);
  return app;
}
