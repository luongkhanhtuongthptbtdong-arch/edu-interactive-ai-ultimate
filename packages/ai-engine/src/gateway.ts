import { AiError, type AiProvider, type GenerateRequest, type GenerateResult, type ProviderId } from './types.js';

export interface GatewayRoute {
  provider: AiProvider;
  model: string;
}

export interface GatewayOptions {
  primary: GatewayRoute;
  fallback?: GatewayRoute | null;
  maxRetries?: number; // số lần thử lại mỗi nhà cung cấp cho lỗi tạm thời
  baseDelayMs?: number;
  /** Chờ tối đa bao lâu theo gợi ý Retry-After của nhà cung cấp (mặc định 65 giây). */
  maxRetryAfterMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onAttempt?: (info: { provider: ProviderId; model: string; attempt: number; error?: AiError; result?: GenerateResult }) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Gọi AI với thử lại có backoff lũy thừa + jitter cho lỗi tạm thời (429 tốc độ, 5xx, timeout, mạng),
 * rồi chuyển sang nhà cung cấp dự phòng nếu được cấu hình. Lỗi xác thực/yêu cầu sai không thử lại.
 */
export class AiGateway {
  constructor(private opts: GatewayOptions) {}

  async generate(req: Omit<GenerateRequest, 'model'>, signal?: AbortSignal): Promise<GenerateResult> {
    const routes = [this.opts.primary, ...(this.opts.fallback ? [this.opts.fallback] : [])];
    const maxRetries = this.opts.maxRetries ?? 2;
    const sleep = this.opts.sleep ?? defaultSleep;
    const base = this.opts.baseDelayMs ?? 800;
    let lastError: AiError | null = null;
    for (const route of routes) {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const result = await route.provider.generate({ ...req, model: route.model }, signal);
          this.opts.onAttempt?.({ provider: route.provider.id, model: route.model, attempt, result });
          return result;
        } catch (e) {
          const err = e instanceof AiError ? e : new AiError('network', String((e as Error)?.message ?? e), route.provider.id);
          lastError = err;
          this.opts.onAttempt?.({ provider: route.provider.id, model: route.model, attempt, error: err });
          if (signal?.aborted) throw err;
          // Hết hạn mức / sai key / không có mô hình: chuyển nhà cung cấp ngay.
          if (!err.retryable) break;
          if (attempt < maxRetries) {
            // Giới hạn tốc độ (vd. key Gemini miễn phí: số lượt/phút): đợi đúng thời gian nhà cung cấp gợi ý, tối đa 65 giây.
            const hinted = err.retryAfterMs !== undefined && err.retryAfterMs <= (this.opts.maxRetryAfterMs ?? 65_000) ? err.retryAfterMs : 0;
            await sleep(Math.max(hinted, base * 2 ** attempt + Math.floor(Math.random() * 250)));
          }
        }
      }
    }
    throw lastError ?? new AiError('not_configured', 'Chưa cấu hình nhà cung cấp AI');
  }
}
