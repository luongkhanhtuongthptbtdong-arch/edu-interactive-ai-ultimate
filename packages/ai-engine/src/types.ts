export type ProviderId = 'openai' | 'gemini';

export interface GenerateRequest {
  system: string;
  prompt: string;
  /** Yêu cầu mô hình trả JSON hợp lệ. */
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  model: string;
}

export interface GenerateResult {
  text: string;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export type AiErrorCode =
  | 'not_configured'
  | 'auth_failed'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'bad_request'
  | 'model_not_found'
  | 'content_blocked'
  | 'unavailable'
  | 'timeout'
  | 'network'
  | 'invalid_output';

export class AiError extends Error {
  constructor(
    public code: AiErrorCode,
    message: string,
    public provider?: ProviderId,
    public status?: number,
  ) {
    super(message);
  }
  /** Lỗi tạm thời: nên thử lại / chuyển nhà cung cấp. */
  get retryable() {
    return this.code === 'rate_limited' || this.code === 'unavailable' || this.code === 'timeout' || this.code === 'network';
  }
}

export interface AiProvider {
  id: ProviderId;
  generate(req: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult>;
  /** Kiểm tra API key bằng cách liệt kê mô hình (không tốn token). */
  listModels(signal?: AbortSignal): Promise<string[]>;
}
