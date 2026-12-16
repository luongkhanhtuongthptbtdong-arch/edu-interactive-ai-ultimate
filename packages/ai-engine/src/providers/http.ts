import { AiError, type ProviderId } from '../types.js';

export type FetchLike = typeof fetch;

/** Gọi HTTP JSON với timeout; ánh xạ lỗi HTTP sang AiError. Không bao giờ đưa API key vào thông điệp lỗi. */
export async function postJson(
  provider: ProviderId,
  fetchImpl: FetchLike,
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: unknown },
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), timeoutMs);
  const onAbort = () => ctrl.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: init.method ?? 'POST',
      headers: { 'Content-Type': 'application/json', ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (ctrl.signal.aborted) throw new AiError('timeout', `${provider}: quá thời gian chờ phản hồi`, provider);
    throw new AiError('network', `${provider}: lỗi kết nối mạng (${(e as Error).message})`, provider);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (res.ok) return body;
  const msg = extractMessage(body) ?? `HTTP ${res.status}`;
  const s = res.status;
  if (s === 401 || s === 403) throw new AiError('auth_failed', `${provider}: API key không hợp lệ hoặc không có quyền (${msg})`, provider, s);
  if (s === 404) throw new AiError('model_not_found', `${provider}: không tìm thấy mô hình/endpoint (${msg})`, provider, s);
  if (s === 429) {
    const quota = /quota|billing|insufficient/i.test(msg);
    throw new AiError(quota ? 'quota_exceeded' : 'rate_limited', `${provider}: ${quota ? 'hết hạn mức/tín dụng' : 'vượt giới hạn tốc độ'} (${msg})`, provider, s);
  }
  if (s >= 500) throw new AiError('unavailable', `${provider}: dịch vụ tạm thời lỗi (${msg})`, provider, s);
  throw new AiError('bad_request', `${provider}: yêu cầu không hợp lệ (${msg})`, provider, s);
}

function extractMessage(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const err = (body as { error?: { message?: unknown } }).error;
  if (err && typeof err.message === 'string') return err.message.slice(0, 300);
  return null;
}
