import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';
import { logger } from './logger.js';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const badRequest = (code: string, msg: string, details?: unknown) => new HttpError(400, code, msg, details);
export const unauthorized = (msg = 'Chưa đăng nhập hoặc phiên đã hết hạn.', code = 'unauthorized') => new HttpError(401, code, msg);
export const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này.', code = 'forbidden') => new HttpError(403, code, msg);
export const notFound = (msg = 'Không tìm thấy dữ liệu.') => new HttpError(404, 'not_found', msg);
export const conflict = (code: string, msg: string) => new HttpError(409, code, msg);

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest(
      'validation_error',
      r.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

/** Bọc handler async để lỗi được chuyển tới error middleware. */
export const ah =
  (fn: (...args: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'validation_error', message: 'Dữ liệu không hợp lệ' } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json', message: 'JSON không hợp lệ' } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'payload_too_large', message: 'Dữ liệu gửi lên quá lớn' } });
    return;
  }
  logger.error('unhandled_error', { path: req.path, method: req.method, err: String(err?.stack ?? err) });
  res.status(500).json({ error: { code: 'internal_error', message: 'Lỗi máy chủ. Vui lòng thử lại sau.' } });
};
