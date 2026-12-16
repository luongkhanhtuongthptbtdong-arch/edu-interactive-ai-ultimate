import { z } from 'zod';

/**
 * Ảnh → bài toán: AI thị giác đọc ảnh đề bài/hình vẽ.
 * Nguyên tắc: tách bạch dữ liệu QUAN SÁT được trong ảnh và dữ liệu SUY LUẬN; không tự thêm số đo.
 * Sau khi AI trả kết quả, checkImageProblem() đối chiếu lại bằng mã (không tin hoàn toàn vào mô hình).
 */

/** ~8 MB ảnh gốc ⇒ ~10,7 triệu ký tự base64. */
export const MAX_IMAGE_BASE64 = 11_000_000;

export const imageProblemInputSchema = z.object({
  image: z.object({
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    base64: z
      .string()
      .min(100, 'Ảnh rỗng')
      .max(MAX_IMAGE_BASE64, 'Ảnh quá lớn (tối đa ~8 MB)')
      .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Dữ liệu ảnh không phải base64'),
  }),
  subject: z.string().trim().max(80).optional(),
  grade: z.number().int().min(1).max(12).optional(),
  /** Văn bản OCR cục bộ (nếu có) — dùng để đối chiếu, không thay thế việc đọc ảnh. */
  ocrText: z.string().max(20_000).optional(),
  /** transcribe: chỉ chép đề; solve: chép đề và giải. */
  task: z.enum(['transcribe', 'solve']).default('transcribe'),
  instructions: z.string().trim().max(1000).optional(),
});
export type ImageProblemInput = z.infer<typeof imageProblemInputSchema>;

export const GIVEN_SOURCES = ['text', 'figure'] as const;

export const imageProblemSchema = z.object({
  /** Chép nguyên văn những gì đọc được trong ảnh; công thức viết LaTeX trong $...$. */
  transcription: z.string().default(''),
  figure: z.object({ present: z.boolean(), description: z.string().default('') }).default({ present: false, description: '' }),
  /** Dữ kiện nhìn thấy trực tiếp trong ảnh (chữ hoặc nhãn trên hình). */
  givens: z
    .array(z.object({ name: z.string().min(1), value: z.string().min(1), unit: z.string().default(''), source: z.enum(GIVEN_SOURCES) }))
    .default([]),
  /** Điều suy ra (không ghi trực tiếp), kèm căn cứ. */
  inferred: z.array(z.object({ statement: z.string().min(1), basis: z.string().default('') })).default([]),
  /** Phần không đọc rõ. */
  unreadable: z.array(z.string()).default([]),
  /** Đề bài đã chuẩn hóa (LaTeX trong $...$), chỉ dùng dữ kiện trong ảnh. */
  problem: z.string().default(''),
  solution: z
    .object({ steps: z.array(z.string().min(1)).min(1), answer: z.string().min(1) })
    .nullable()
    .optional(),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});
export type ImageProblem = z.infer<typeof imageProblemSchema>;

export interface ImageProblemIssue {
  severity: 'error' | 'warning';
  message: string;
}

export const IMAGE_PROBLEM_SYSTEM = `Bạn là giáo viên đọc ảnh chụp đề bài (có thể có hình vẽ hình học, đồ thị, bảng).
Quy tắc bắt buộc:
- "transcription": chép NGUYÊN VĂN chữ trong ảnh theo thứ tự đọc; công thức viết LaTeX trong $...$. Không sửa nội dung, không thêm chữ.
- "givens": CHỈ các dữ kiện nhìn thấy trực tiếp: source="text" nếu nằm trong chữ đề, source="figure" nếu là nhãn/số ghi trên hình.
- "inferred": điều bạn suy ra mà ảnh không ghi trực tiếp (ví dụ góc vuông suy từ ký hiệu ô vuông), luôn kèm "basis".
- TUYỆT ĐỐI không tự thêm số đo, độ dài, góc, tọa độ không có trong ảnh. Không ước lượng kích thước bằng mắt trên hình vẽ.
- Chỗ mờ/không chắc: ghi vào "unreadable", không đoán. Nếu ảnh không phải đề bài, để "problem" rỗng và confidence="low".
- "problem": đề bài đã chuẩn hóa, chỉ dùng dữ kiện trong "givens".
- "solution": chỉ khi được yêu cầu giải; nếu thiếu dữ kiện để giải, đặt null và nêu lý do trong "unreadable".
- Chỉ trả về MỘT đối tượng JSON.`;

export function imageProblemPrompt(i: ImageProblemInput): string {
  return `${i.subject ? `Môn: ${i.subject}. ` : ''}${i.grade ? `Lớp: ${i.grade}. ` : ''}Nhiệm vụ: ${
    i.task === 'solve' ? 'chép đề và GIẢI từng bước' : 'chỉ chép và chuẩn hóa đề, KHÔNG giải (solution=null)'
  }.
${i.instructions ? `Yêu cầu thêm của giáo viên: ${i.instructions}\n` : ''}${
    i.ocrText ? `Văn bản OCR tự động (có thể sai chính tả, chỉ để tham khảo — ưu tiên những gì nhìn thấy trong ảnh):\n"""\n${i.ocrText}\n"""\n` : ''
  }Trả về JSON:
{"transcription": string, "figure": {"present": boolean, "description": string},
 "givens": [{"name": string, "value": string, "unit": string, "source": "text"|"figure"}],
 "inferred": [{"statement": string, "basis": string}], "unreadable": [string],
 "problem": string, "solution": {"steps": [string], "answer": string} | null,
 "confidence": "high"|"medium"|"low"}`;
}

/** Các số xuất hiện trong văn bản (chuẩn hóa dấu thập phân phẩy/chấm). */
export function extractNumbers(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const n = Number(m[0].replace(',', '.'));
    if (Number.isFinite(n)) out.add(String(n));
  }
  return out;
}

function latexBalanced(t: string): string | null {
  if ((t.match(/(?<!\\)\$/g) ?? []).length % 2 !== 0) return 'thiếu dấu $ đóng/mở';
  let depth = 0;
  for (let k = 0; k < t.length; k++) {
    if (t[k] === '\\') {
      k++;
      continue;
    }
    if (t[k] === '{') depth++;
    else if (t[k] === '}' && --depth < 0) return 'ngoặc nhọn không cân bằng';
  }
  return depth === 0 ? null : 'ngoặc nhọn không cân bằng';
}

/** Kiểm tra kết quả AI: số liệu trong đề phải có trong ảnh; cảnh báo chỗ chưa chắc chắn. */
export function checkImageProblem(r: ImageProblem, ocrText?: string): ImageProblemIssue[] {
  const issues: ImageProblemIssue[] = [];
  if (!r.problem.trim() && !r.transcription.trim()) issues.push({ severity: 'error', message: 'AI không đọc được đề bài trong ảnh.' });

  const seen = extractNumbers(r.transcription);
  for (const g of r.givens) for (const n of extractNumbers(g.value)) if (g.source === 'figure') seen.add(n);

  for (const g of r.givens) {
    if (g.source !== 'text') continue;
    for (const n of extractNumbers(g.value))
      if (!extractNumbers(r.transcription).has(n))
        issues.push({ severity: 'warning', message: `Dữ kiện "${g.name} = ${g.value}" ghi là từ chữ đề nhưng không có trong phần chép nguyên văn.` });
  }
  const invented = [...extractNumbers(r.problem)].filter((n) => !seen.has(n));
  if (invented.length)
    issues.push({
      severity: 'error',
      message: `Đề chuẩn hóa có số liệu không thấy trong ảnh: ${invented.join(', ')}. Kiểm tra lại — có thể AI đã tự thêm.`,
    });

  if (ocrText?.trim()) {
    const ocr = extractNumbers(ocrText);
    const missing = [...extractNumbers(r.transcription)].filter((n) => !ocr.has(n));
    if (missing.length && ocr.size)
      issues.push({ severity: 'warning', message: `Số ${missing.join(', ')} trong bản chép của AI không có trong kết quả OCR cục bộ — đối chiếu lại với ảnh.` });
  }
  for (const [label, text] of [
    ['Bản chép', r.transcription],
    ['Đề chuẩn hóa', r.problem],
  ] as const) {
    const e = latexBalanced(text);
    if (e) issues.push({ severity: 'warning', message: `${label}: công thức LaTeX ${e}.` });
  }
  if (r.unreadable.length) issues.push({ severity: 'warning', message: `Có ${r.unreadable.length} chỗ AI không đọc rõ — xem mục "Không đọc rõ".` });
  if (r.confidence === 'low') issues.push({ severity: 'warning', message: 'AI đánh giá độ tin cậy thấp — cần giáo viên kiểm tra kỹ.' });
  if (r.figure.present && r.inferred.length === 0 && r.givens.every((g) => g.source !== 'figure'))
    issues.push({ severity: 'warning', message: 'Ảnh có hình vẽ nhưng không có dữ kiện nào lấy từ hình — kiểm tra lại hình.' });
  return issues;
}
