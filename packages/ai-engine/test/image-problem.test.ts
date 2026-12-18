import { describe, expect, it } from 'vitest';
import { GeminiProvider, OpenAiProvider, checkImageProblem, extractNumbers, imageProblemInputSchema, imageProblemSchema } from '../src/index.js';

const IMG = { mimeType: 'image/png' as const, base64: 'iVBORw0KGgo'.padEnd(200, 'A') };
function capture() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- thân yêu cầu JSON tùy ý trong test
  const calls: { url: string; body: any }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(
      String(url).includes('openai')
        ? JSON.stringify({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] })
        : JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] }, finishReason: 'STOP' }] }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { calls, f };
}

describe('ảnh gửi tới nhà cung cấp', () => {
  it('OpenAI: nội dung dạng mảng text + image_url data URL', async () => {
    const { calls, f } = capture();
    await new OpenAiProvider({ apiKey: 'k', baseUrl: 'https://openai.test/v1', fetchImpl: f }).generate({ system: 'S', prompt: 'P', model: 'm', images: [IMG] });
    const content = calls[0]!.body.messages[1].content;
    expect(content[0]).toEqual({ type: 'text', text: 'P' });
    expect(content[1].image_url.url).toBe(`data:image/png;base64,${IMG.base64}`);
  });
  it('Gemini: inlineData', async () => {
    const { calls, f } = capture();
    await new GeminiProvider({ apiKey: 'k', baseUrl: 'https://gemini.test/v1beta', fetchImpl: f }).generate({ system: 'S', prompt: 'P', model: 'm', images: [IMG] });
    expect(calls[0]!.body.contents[0].parts[1]).toEqual({ inlineData: { mimeType: 'image/png', data: IMG.base64 } });
  });
  it('không có ảnh thì giữ định dạng chuỗi', async () => {
    const { calls, f } = capture();
    await new OpenAiProvider({ apiKey: 'k', baseUrl: 'https://openai.test/v1', fetchImpl: f }).generate({ system: 'S', prompt: 'P', model: 'm' });
    expect(calls[0]!.body.messages[1].content).toBe('P');
  });
});

describe('kiểm tra đầu vào ảnh', () => {
  it('từ chối loại ảnh/không phải base64', () => {
    expect(imageProblemInputSchema.safeParse({ image: { ...IMG, mimeType: 'image/gif' } }).success).toBe(false);
    expect(imageProblemInputSchema.safeParse({ image: { ...IMG, base64: 'data:image/png;base64,' + IMG.base64 } }).success).toBe(false);
    expect(imageProblemInputSchema.parse({ image: IMG }).task).toBe('transcribe');
  });
});

describe('checkImageProblem', () => {
  const good = imageProblemSchema.parse({
    transcription: 'Bài 1. Cho tam giác ABC vuông tại A, biết AB = 6 cm và AC = 8 cm. Tính BC.',
    figure: { present: true, description: 'Tam giác ABC, ký hiệu góc vuông tại A' },
    givens: [
      { name: 'AB', value: '6', unit: 'cm', source: 'text' },
      { name: 'AC', value: '8', unit: 'cm', source: 'text' },
    ],
    inferred: [{ statement: 'Áp dụng định lý Pythago', basis: 'tam giác vuông tại A' }],
    problem: 'Cho tam giác $ABC$ vuông tại $A$, $AB = 6$ cm, $AC = 8$ cm. Tính $BC$.',
    solution: { steps: ['$BC^2 = AB^2 + AC^2 = 36 + 64 = 100$'], answer: '$BC = 10$ cm' },
    confidence: 'high',
  });
  it('kết quả đúng không có lỗi', () => {
    expect(checkImageProblem(good, 'Bài 1. Cho tam giác ABC vuông tại A, biết AB = 6 cm và AC = 8 cm.')).toEqual([]);
  });
  it('phát hiện số đo bị AI tự thêm vào đề', () => {
    const bad = { ...good, problem: good.problem + ' Biết góc $B = 37^\\circ$.' };
    const issues = checkImageProblem(bad);
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('37'))).toBe(true);
  });
  it('số ghi trên hình (source=figure) được chấp nhận trong đề', () => {
    const r = { ...good, givens: [...good.givens, { name: 'góc B', value: '37°', unit: '', source: 'figure' as const }], problem: good.problem + ' Góc $B=37^\\circ$.' };
    expect(checkImageProblem(r).filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('cảnh báo khi khác OCR, khi không đọc rõ, LaTeX lỗi, độ tin cậy thấp', () => {
    const r = { ...good, unreadable: ['dòng 3'], confidence: 'low' as const, problem: 'Cho $AB = 6' };
    const msgs = checkImageProblem(r, 'AB = 5 cm, AC = 8 cm').map((i) => i.message).join('\n');
    expect(msgs).toMatch(/OCR cục bộ/);
    expect(msgs).toMatch(/không đọc rõ/);
    expect(msgs).toMatch(/LaTeX/);
    expect(msgs).toMatch(/tin cậy thấp/);
  });
  it('ảnh không có đề → lỗi', () => {
    expect(checkImageProblem(imageProblemSchema.parse({})).some((i) => i.severity === 'error')).toBe(true);
  });
  it('extractNumbers chuẩn hóa dấu phẩy thập phân', () => {
    expect([...extractNumbers('a = 2,5 và b = 2.50; c = 7')]).toEqual(['2.5', '7']);
  });
});
