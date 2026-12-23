export type ProviderId = 'openai' | 'gemini';

export interface GenerateRequest {
  system: string;
  prompt: string;
  /** Yêu cầu mô hình trả JSON hợp lệ. */
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  model: string;
  /** Ảnh đính kèm (mô hình phải hỗ trợ thị giác). */
  images?: AiImage[];
}

export interface AiImage {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Dữ liệu ảnh mã hóa base64 (không có tiền tố data:). */
  base64: string;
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
    /** Mô hình gợi ý chờ bao lâu rồi thử lại (429 giới hạn tốc độ có RetryInfo). */
    public retryAfterMs?: number,
    /** Phản hồi bị cắt vì hết giới hạn token đầu ra (có thể thử lại với giới hạn lớn hơn). */
    public truncated = false,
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
