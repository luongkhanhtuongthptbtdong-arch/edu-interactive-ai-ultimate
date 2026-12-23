import type { ProviderId } from './types.js';

/**
 * Chọn mô hình thay thế khi mô hình đang cấu hình bị nhà cung cấp ngừng (HTTP 404) hoặc chưa có trong tài khoản.
 * Chỉ chọn trong danh sách mô hình chính API key đó liệt kê được (không đoán tên). Ưu tiên bản ổn định, nhanh, rẻ:
 *  - Gemini: gemini-<phiên bản>-flash mới nhất (bỏ lite/preview/exp/image/tts/live), rồi gemini-flash-latest, rồi pro.
 *  - OpenAI: gpt-<phiên bản>-mini mới nhất, rồi gpt-<phiên bản> mới nhất.
 */
export function pickModel(provider: ProviderId, available: readonly string[], current?: string): string | null {
  const names = available.map((m) => m.replace(/^models\//, ''));
  if (current && names.includes(current)) return current;
  const ver = (m: string) => (m.match(/(\d+(?:\.\d+)?)/)?.[1] ?? '0').split('.').map(Number);
  const newest = (xs: string[]) =>
    xs.sort((a, b) => {
      const [a1 = 0, a2 = 0] = ver(a);
      const [b1 = 0, b2 = 0] = ver(b);
      return b1 - a1 || b2 - a2 || a.length - b.length;
    })[0] ?? null;
  if (provider === 'gemini') {
    const bad = /lite|preview|exp|image|tts|audio|live|embedding|aqa|thinking|vision|learnlm|nano|banana|robotics|computer/i;
    return (
      newest(names.filter((m) => /^gemini-\d+(\.\d+)?-flash(-\d{3})?$/.test(m))) ??
      (names.includes('gemini-flash-latest') ? 'gemini-flash-latest' : null) ??
      newest(names.filter((m) => /^gemini-.*flash/.test(m) && !bad.test(m))) ??
      newest(names.filter((m) => /^gemini-\d+(\.\d+)?-pro$/.test(m))) ??
      newest(names.filter((m) => /^gemini-/.test(m) && !bad.test(m)))
    );
  }
  const bad = /audio|realtime|search|transcribe|tts|image|codex|instruct|nano|-chat-|deep-research|computer/i;
  return (
    newest(names.filter((m) => /^gpt-\d+(\.\d+)?-mini$/.test(m))) ??
    newest(names.filter((m) => /^gpt-\d+(\.\d+)?$/.test(m))) ??
    newest(names.filter((m) => /^gpt-/.test(m) && !bad.test(m)))
  );
}
