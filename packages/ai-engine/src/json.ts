import type { ZodType } from 'zod';
import { AiError } from './types.js';

/** Lấy đối tượng JSON từ phản hồi mô hình (chịu được ```json fences và văn bản thừa). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.search(/[[{]/);
    const end = Math.max(candidate.lastIndexOf('}'), candidate.lastIndexOf(']'));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        /* rơi xuống lỗi */
      }
    }
  }
  throw new AiError('invalid_output', 'Phản hồi AI không phải JSON hợp lệ');
}

export function parseWithSchema<T>(text: string, schema: ZodType<T>): T {
  const raw = extractJson(text);
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issues = r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new AiError('invalid_output', `Phản hồi AI sai cấu trúc: ${issues}`);
  }
  return r.data;
}
