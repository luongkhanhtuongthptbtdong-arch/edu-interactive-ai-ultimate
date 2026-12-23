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
  const reasons = errorReasons(body);
  // Gemini trả 400 INVALID_ARGUMENT (reason API_KEY_INVALID) khi key sai, không phải 401.
  if (reasons.includes('API_KEY_INVALID') || /api key not valid|incorrect api key|invalid api key/i.test(msg))
    throw new AiError('auth_failed', `${provider}: API key không hợp lệ (${msg})`, provider, s);
  if (s === 401 || s === 403) throw new AiError('auth_failed', `${provider}: API key không hợp lệ hoặc không có quyền (${msg})`, provider, s);
  if (s === 404) throw new AiError('model_not_found', `${provider}: không tìm thấy mô hình/endpoint (${msg})`, provider, s);
  if (s === 429) {
    const retryAfterMs = retryDelayMs(body, res.headers.get('retry-after'));
    const quotaIds = quotaIdsOf(body);
    // Gemini báo cả giới hạn theo phút là "exceeded your current quota" nhưng kèm RetryInfo: đó là giới hạn tốc độ, đợi rồi thử lại được.
    const perDay = quotaIds.some((q) => /PerDay|PerMonth/i.test(q));
    const quota = perDay || (/quota|billing|insufficient/i.test(msg) && retryAfterMs === undefined);
    throw new AiError(
      quota ? 'quota_exceeded' : 'rate_limited',
      `${provider}: ${quota ? (perDay ? 'đã hết lượt dùng trong ngày của API key' : 'hết hạn mức/tín dụng') : 'vượt giới hạn tốc độ'} (${msg})`,
      provider,
      s,
      quota ? undefined : retryAfterMs,
    );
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

type Detail = { '@type'?: string; reason?: string; retryDelay?: string; violations?: { quotaId?: string }[] };
function details(body: unknown): Detail[] {
  const err = (body as { error?: { details?: unknown } } | null)?.error;
  return Array.isArray(err?.details) ? (err.details as Detail[]) : [];
}
function errorReasons(body: unknown): string[] {
  return details(body).map((d) => d.reason ?? '').filter(Boolean);
}
function quotaIdsOf(body: unknown): string[] {
  return details(body).flatMap((d) => (d.violations ?? []).map((v) => v.quotaId ?? '')).filter(Boolean);
}
/** Thời gian chờ gợi ý: RetryInfo.retryDelay ("37s" / "1.5s") hoặc header Retry-After (giây). */
export function retryDelayMs(body: unknown, header: string | null): number | undefined {
  const d = details(body).find((x) => typeof x.retryDelay === 'string')?.retryDelay;
  const m = d?.match(/^([\d.]+)s$/);
  if (m) return Math.round(Number(m[1]) * 1000);
  if (header && /^\d+$/.test(header.trim())) return Number(header.trim()) * 1000;
  return undefined;
}
