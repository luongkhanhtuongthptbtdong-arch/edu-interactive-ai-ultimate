import { checkQuestions, LEVEL_LABELS, QUESTION_LEVELS, TYPE_LABELS, type Question, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import { z } from 'zod';
import { b, cell, rich, t, type Block, type Cell, type DocModel, type Inline } from './model.js';

/**
 * Tạo đề kiểm tra từ ngân hàng câu hỏi theo ma trận (chương × mức độ × dạng), nhiều mã đề, trộn câu/phương án
 * bằng bộ sinh ngẫu nhiên có hạt giống (cùng hạt giống → cùng kết quả, để in lại được), kèm đáp án và ma trận.
 * Không tự sinh hay sửa câu hỏi: chỉ chọn và sắp xếp câu đã có trong ngân hàng.
 */

export interface BankItem {
  id: string;
  chapter: string;
  question: Question;
}

const rowSchema = z.object({
  /** Chương/chủ đề; chuỗi rỗng = lấy từ mọi chương. */
  chapter: z.string().max(200).default(''),
  level: z.enum(QUESTION_LEVELS),
  count: z.number().int().min(1).max(60),
});

export const examPartSchema = z.object({
  type: z.enum(['mcq', 'true_false', 'short_answer', 'essay', 'matching', 'fill_blank']),
  /** Điểm mỗi câu (tự luận: dùng điểm riêng của câu nếu có, nếu không dùng giá trị này). */
  pointsPerQuestion: z.number().min(0).max(10),
  rows: z.array(rowSchema).min(1).max(40),
});
export type ExamPart = z.infer<typeof examPartSchema>;

export const examSpecSchema = z.object({
  examName: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(80),
  grade: z.number().int().min(1).max(12),
  durationMinutes: z.number().int().min(5).max(300),
  /** Dòng tiêu đề bên trái (Sở / Trường), mỗi phần tử một dòng. */
  authority: z.array(z.string().trim().max(150)).max(3).default([]),
  schoolYear: z.string().trim().max(40).default(''),
  codes: z.number().int().min(1).max(24),
  codeStart: z.number().int().min(1).max(9000).default(101),
  seed: z.string().trim().min(1).max(100),
  shuffleQuestions: z.boolean().default(true),
  shuffleOptions: z.boolean().default(true),
  /** Trộn các ý a, b, c, d của câu Đúng/Sai (mặc định không: các ý thường phụ thuộc thứ tự). */
  shuffleStatements: z.boolean().default(false),
  /** Cách tính điểm câu Đúng/Sai: thang 2025 (1 ý 10%, 2 ý 25%, 3 ý 50%, 4 ý 100% điểm câu) hoặc chia đều theo ý. */
  trueFalseScoring: z.enum(['ladder2025', 'perStatement']).default('ladder2025'),
  parts: z.array(examPartSchema).min(1).max(6),
});
export type ExamSpec = z.input<typeof examSpecSchema>;
type Spec = z.output<typeof examSpecSchema>;

// ---------- Ngẫu nhiên có hạt giống ----------

function seedHash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
/** mulberry32 */
export function seededRng(seed: string): () => number {
  let a = seedHash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(arr: readonly T[], rng: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---------- Lập kế hoạch (chọn câu) ----------

export interface Shortage {
  part: number;
  type: QuestionType;
  chapter: string;
  level: QuestionLevel;
  needed: number;
  available: number;
}
export interface PlanIssue {
  severity: 'error' | 'warning';
  message: string;
  questionId?: string;
}
export interface ExamPlan {
  spec: Spec;
  /** Câu đã chọn theo từng phần (thứ tự gốc). */
  parts: { part: ExamPart; items: (BankItem & { row: number })[] }[];
  shortages: Shortage[];
  issues: PlanIssue[];
  totalPoints: number;
}

/** Phương án phụ thuộc vị trí ("Cả A và B", "Tất cả các đáp án trên"...) → không trộn phương án của câu đó. */
const POSITIONAL = /(tất cả|cả hai|cả ba|cả [a-d] và [a-d]|[a-d] và [a-d] (đều )?đúng|các (đáp án|phương án|ý) trên|không có (đáp án|phương án|câu) nào|đáp án [a-d]\b|phương án [a-d]\b|all of the above|none of the above|both [a-d] and [a-d])/i;
export const hasPositionalOptions = (q: Extract<Question, { type: 'mcq' }>) => q.options.some((o) => POSITIONAL.test(o.normalize('NFC')));

const questionPoints = (part: ExamPart, q: Question) => (part.type === 'essay' && q.points ? q.points : part.pointsPerQuestion);

export function planExam(bank: BankItem[], specInput: ExamSpec): ExamPlan {
  const spec = examSpecSchema.parse(specInput);
  const rng = seededRng(`${spec.seed}|chon`);
  const used = new Set<string>();
  const shortages: Shortage[] = [];
  const issues: PlanIssue[] = [];
  const parts: ExamPlan['parts'] = [];
  const typeCount = new Map<string, number>();
  for (const pt of spec.parts) typeCount.set(pt.type, (typeCount.get(pt.type) ?? 0) + 1);
  for (const [ty, n] of typeCount) if (n > 1) issues.push({ severity: 'warning', message: `Có ${n} phần cùng dạng "${TYPE_LABELS[ty as QuestionType]}".` });

  spec.parts.forEach((part, pi) => {
    const items: (BankItem & { row: number })[] = [];
    part.rows.forEach((row, ri) => {
      const cands = bank.filter(
        (it) => !used.has(it.id) && it.question.type === part.type && it.question.level === row.level && (!row.chapter || it.chapter === row.chapter),
      );
      if (cands.length < row.count) shortages.push({ part: pi, type: part.type, chapter: row.chapter, level: row.level, needed: row.count, available: cands.length });
      for (const it of shuffled(cands, rng).slice(0, row.count)) {
        used.add(it.id);
        items.push({ ...it, row: ri });
      }
    });
    parts.push({ part, items });
  });

  // Kiểm tra nhất quán từng câu (cấu trúc đáp án, LaTeX cân bằng, chỗ trống...) trước khi đưa vào đề.
  const all = parts.flatMap((p) => p.items);
  for (const iss of checkQuestions(all.map((i) => i.question))) {
    const it = all[iss.index];
    issues.push({ severity: iss.severity, message: `Câu "${(it?.question.stem ?? '').slice(0, 60)}": ${iss.message}`, questionId: it?.id });
  }
  for (const p of parts) {
    if (p.part.type === 'mcq')
      for (const it of p.items) {
        const q = it.question as Extract<Question, { type: 'mcq' }>;
        if (q.options.length !== 4) issues.push({ severity: 'warning', message: `Câu "${q.stem.slice(0, 60)}" có ${q.options.length} phương án (đề chuẩn dùng 4).`, questionId: it.id });
      }
    if (p.part.type === 'true_false' && spec.trueFalseScoring === 'ladder2025')
      for (const it of p.items) {
        const q = it.question as Extract<Question, { type: 'true_false' }>;
        if (q.statements.length !== 4)
          issues.push({ severity: 'warning', message: `Câu Đúng/Sai "${q.stem.slice(0, 60)}" có ${q.statements.length} ý; thang điểm 2025 áp dụng cho câu 4 ý.`, questionId: it.id });
      }
  }
  const totalPoints = Math.round(parts.reduce((s, p) => s + p.items.reduce((x, it) => x + questionPoints(p.part, it.question), 0), 0) * 1000) / 1000;
  if (!shortages.length && Math.abs(totalPoints - 10) > 1e-9) issues.push({ severity: 'warning', message: `Tổng điểm của đề là ${fmtNum(totalPoints)} (không phải 10).` });
  return { spec, parts, shortages, issues, totalPoints };
}

// ---------- Sinh các mã đề ----------

export interface VersionQuestion {
  number: number;
  bankId: string;
  points: number;
  question: Question;
  /** mcq: thứ tự phương án hiển thị (chỉ số gốc). */
  optionOrder?: number[];
  /** true_false: thứ tự ý hiển thị (chỉ số gốc). */
  statementOrder?: number[];
  /** matching: thứ tự cột phải hiển thị (chỉ số gốc). */
  rightOrder?: number[];
}
export interface ExamVersion {
  code: string;
  parts: { part: ExamPart; questions: VersionQuestion[] }[];
}
export interface BuiltExam {
  spec: Spec;
  plan: ExamPlan;
  versions: ExamVersion[];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function buildExam(plan: ExamPlan): BuiltExam {
  if (plan.shortages.length) throw new Error('Ngân hàng không đủ câu hỏi cho ma trận đã chọn.');
  if (plan.issues.some((i) => i.severity === 'error')) throw new Error('Có câu hỏi lỗi nhất quán; hãy sửa trong ngân hàng trước khi tạo đề.');
  const { spec } = plan;
  const versions: ExamVersion[] = [];
  for (let v = 0; v < spec.codes; v++) {
    const code = String(spec.codeStart + v).padStart(3, '0');
    const rng = seededRng(`${spec.seed}|ma|${code}`);
    let number = 0;
    const parts = plan.parts.map(({ part, items }) => {
      const order = spec.shuffleQuestions ? shuffled(items, rng) : items;
      const questions = order.map((it): VersionQuestion => {
        const q = it.question;
        const vq: VersionQuestion = { number: ++number, bankId: it.id, points: questionPoints(part, q), question: q };
        if (q.type === 'mcq') vq.optionOrder = spec.shuffleOptions && !hasPositionalOptions(q) ? shuffled(range(q.options.length), rng) : range(q.options.length);
        if (q.type === 'true_false') vq.statementOrder = spec.shuffleStatements ? shuffled(range(q.statements.length), rng) : range(q.statements.length);
        if (q.type === 'matching') vq.rightOrder = shuffled(range(q.pairs.length), rng);
        return vq;
      });
      return { part, questions };
    });
    versions.push({ code, parts });
  }
  return { spec, plan, versions };
}

// ---------- Đáp án ----------

const LETTERS = 'ABCDEF';
const lower = 'abcdef';

/** Đáp án của một câu trong một mã đề, dạng chữ ngắn để ghi vào bảng. */
export function answerOf(vq: VersionQuestion): string {
  const q = vq.question;
  switch (q.type) {
    case 'mcq':
      return LETTERS[vq.optionOrder!.indexOf(q.answerIndex)] ?? '?';
    case 'true_false':
      return vq.statementOrder!.map((orig, i) => `${lower[i]}) ${q.statements[orig]!.correct ? 'Đ' : 'S'}`).join('  ');
    case 'short_answer':
      return q.answer;
    case 'fill_blank':
      return q.answers.join('; ');
    case 'matching':
      return range(q.pairs.length)
        .map((i) => `${i + 1}–${lower[vq.rightOrder!.indexOf(i)] ?? '?'}`)
        .join(', ');
    case 'essay':
      return 'Xem hướng dẫn chấm';
  }
}

// ---------- Dựng tài liệu ----------

export function fmtNum(n: number): string {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

const PART_INTRO: Record<QuestionType, (from: number, to: number) => string> = {
  mcq: (a, z2) => `Câu trắc nghiệm nhiều phương án lựa chọn. Thí sinh trả lời từ câu ${a} đến câu ${z2}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.`,
  true_false: (a, z2) => `Câu trắc nghiệm đúng sai. Thí sinh trả lời từ câu ${a} đến câu ${z2}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.`,
  short_answer: (a, z2) => `Câu trắc nghiệm trả lời ngắn. Thí sinh trả lời từ câu ${a} đến câu ${z2}.`,
  essay: (a, z2) => `Tự luận. Thí sinh trình bày lời giải từ câu ${a} đến câu ${z2}.`,
  matching: (a, z2) => `Ghép đôi. Thí sinh trả lời từ câu ${a} đến câu ${z2}: ghép mỗi mục ở cột trái với một mục ở cột phải.`,
  fill_blank: (a, z2) => `Điền khuyết. Thí sinh trả lời từ câu ${a} đến câu ${z2}: điền vào chỗ trống.`,
};
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/** Độ dài hiển thị ước lượng của chuỗi có LaTeX (để chọn cách xếp phương án). */
function visualLength(s: string): number {
  return s
    .replace(/\$([^$]*)\$/g, (_m, x: string) => x.replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}^_\\\s]/g, ''))
    .trim().length;
}

function withPrefix(prefix: Inline[], text: string): Inline[] {
  return [...prefix, ...rich(text)];
}

function questionBlocks(vq: VersionQuestion): Block[] {
  const q = vq.question;
  const head: Inline[] = [b(`Câu ${vq.number}.`), t(' ')];
  const pointsNote: Inline[] = q.type === 'essay' ? [t(` (${fmtNum(vq.points)} điểm)`, { italic: true })] : [];
  const blocks: Block[] = [{ type: 'paragraph', runs: [...withPrefix(head, q.stem), ...pointsNote], keepNext: q.type !== 'essay', spaceAfterPt: 2, align: 'both' }];
  if (q.type === 'mcq') {
    const opts = vq.optionOrder!.map((orig, i) => withPrefix([b(`${LETTERS[i]}. `)], q.options[orig]!));
    const maxLen = Math.max(...vq.optionOrder!.map((o) => visualLength(q.options[o]!)));
    const perRow = maxLen <= 14 ? 4 : maxLen <= 30 ? 2 : 1;
    if (perRow === 1) blocks.push(...opts.map((runs): Block => ({ type: 'paragraph', runs, indentCm: 0.5, spaceAfterPt: 1 })));
    else {
      const rows: Block[][] = [];
      for (let i = 0; i < opts.length; i += perRow) rows.push(opts.slice(i, i + perRow).map((runs): Block => ({ type: 'paragraph', runs, spaceAfterPt: 0 })));
      blocks.push({ type: 'table', borders: false, rows: rows.map((r) => range(perRow).map((c) => ({ blocks: r[c] ? [r[c]] : [] }))) });
    }
  } else if (q.type === 'true_false') {
    for (const [i, orig] of vq.statementOrder!.entries())
      blocks.push({ type: 'paragraph', runs: withPrefix([t(`${lower[i]}) `)], q.statements[orig]!.text), indentCm: 0.5, spaceAfterPt: 1, align: 'both' });
  } else if (q.type === 'matching') {
    const rows = range(q.pairs.length).map((i) => [
      { blocks: [{ type: 'paragraph' as const, runs: withPrefix([b(`${i + 1}. `)], q.pairs[i]!.left) }] },
      { blocks: [{ type: 'paragraph' as const, runs: withPrefix([b(`${lower[i]}) `)], q.pairs[vq.rightOrder![i]!]!.right) }] },
    ]);
    blocks.push({ type: 'table', rows: [[cell('Cột A', 'EDEDED'), cell('Cột B', 'EDEDED')], ...rows], headerRows: 1 });
  }
  return blocks;
}

function headerBlocks(spec: Spec, code: string | null, title: string): Block[] {
  const left: Block[] = spec.authority.filter(Boolean).map((s, i, arr) => ({ type: 'paragraph', runs: [t(s, { bold: i === arr.length - 1 })], align: 'center', spaceAfterPt: 0 }));
  const right: Block[] = [
    { type: 'paragraph', runs: [b(spec.examName.toUpperCase())], align: 'center', spaceAfterPt: 0 },
    { type: 'paragraph', runs: [b(`Môn: ${spec.subject} – Lớp ${spec.grade}`)], align: 'center', spaceAfterPt: 0 },
    ...(spec.schoolYear ? [{ type: 'paragraph' as const, runs: [t(`Năm học ${spec.schoolYear}`)], align: 'center' as const, spaceAfterPt: 0 }] : []),
    { type: 'paragraph', runs: [t(`Thời gian làm bài: ${spec.durationMinutes} phút, không kể thời gian phát đề`, { italic: true })], align: 'center', spaceAfterPt: 0 },
  ];
  const out: Block[] = [{ type: 'table', borders: false, widths: [40, 60], rows: [[{ blocks: left.length ? left : [] }, { blocks: right }]] }];
  if (title) out.push({ type: 'paragraph', runs: [b(title)], align: 'center', spaceAfterPt: 4 });
  return out;
}

export function examDocModel(exam: BuiltExam, version: ExamVersion): DocModel {
  const { spec } = exam;
  const totalQ = version.parts.reduce((s, p) => s + p.questions.length, 0);
  const blocks: Block[] = [
    ...headerBlocks(spec, version.code, ''),
    {
      type: 'table',
      borders: false,
      widths: [72, 28],
      rows: [
        [
          { blocks: [{ type: 'paragraph', runs: [t('Họ và tên thí sinh: ………………………………………')], spaceAfterPt: 0 }, { type: 'paragraph', runs: [t('Số báo danh: ……………………………')], spaceAfterPt: 0 }] },
          { blocks: [{ type: 'paragraph', runs: [b(`Mã đề ${version.code}`)], align: 'center' }] },
        ],
      ],
    },
    { type: 'paragraph', runs: [t(`(Đề gồm ${totalQ} câu)`, { italic: true })], align: 'center' },
  ];
  version.parts.forEach(({ part, questions }, pi) => {
    if (!questions.length) return;
    const first = questions[0]!.number;
    const last = questions[questions.length - 1]!.number;
    blocks.push({ type: 'paragraph', runs: [b(`PHẦN ${ROMAN[pi]}. `), t(PART_INTRO[part.type](first, last))], align: 'both', keepNext: true, spaceAfterPt: 4 });
    for (const vq of questions) blocks.push(...questionBlocks(vq));
  });
  blocks.push({ type: 'paragraph', runs: [b('------ HẾT ------')], align: 'center' });
  blocks.push({ type: 'paragraph', runs: [t('Thí sinh không được sử dụng tài liệu. Cán bộ coi thi không giải thích gì thêm.', { italic: true })], align: 'center' });
  return { title: `${spec.examName} – ${spec.subject} ${spec.grade} – Mã đề ${version.code}`, subject: spec.subject, blocks, footer: `Mã đề ${version.code}`, pageNumbers: true };
}

function tfScoringNote(spec: Spec, points: number): string {
  if (spec.trueFalseScoring === 'perStatement') return `Mỗi ý đúng được ${fmtNum(points / 4)} điểm (câu 4 ý).`;
  return `Mỗi câu ${fmtNum(points)} điểm: đúng 1 ý được ${fmtNum(points * 0.1)} điểm; đúng 2 ý được ${fmtNum(points * 0.25)} điểm; đúng 3 ý được ${fmtNum(points * 0.5)} điểm; đúng cả 4 ý được ${fmtNum(points)} điểm.`;
}

/** Ma trận đề: số câu theo chương × mức độ (đếm từ các câu thực tế đã chọn). */
export function matrixBlocks(plan: ExamPlan): Block[] {
  const chapters = [...new Set(plan.parts.flatMap((p) => p.items.map((i) => i.chapter || '(Không ghi chương)')))];
  const header = [cell('Chương / chủ đề', 'D9E2F3'), ...QUESTION_LEVELS.map((l) => cell(LEVEL_LABELS[l], 'D9E2F3')), cell('Tổng', 'D9E2F3')];
  const count = (ch: string | null, lv: QuestionLevel | null) =>
    plan.parts.reduce((s, p) => s + p.items.filter((i) => (ch === null || (i.chapter || '(Không ghi chương)') === ch) && (lv === null || i.question.level === lv)).length, 0);
  const rows = chapters.map((ch) => [cell(ch), ...QUESTION_LEVELS.map((l) => cell(String(count(ch, l) || ''))), cell(String(count(ch, null)))]);
  const total = [cell([{ type: 'paragraph', runs: [b('Tổng')] }]), ...QUESTION_LEVELS.map((l) => cell(String(count(null, l)))), cell(String(count(null, null)))];
  return [{ type: 'table', headerRows: 1, widths: [36, 13, 13, 13, 13, 12], rows: [header, ...rows, total] }];
}

export function answerKeyDocModel(exam: BuiltExam): DocModel {
  const { spec, plan } = exam;
  const blocks: Block[] = [...headerBlocks(spec, null, 'ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM')];
  blocks.push({ type: 'paragraph', runs: [t(`Tổng điểm: ${fmtNum(plan.totalPoints)}. Số mã đề: ${exam.versions.length}. Hạt giống trộn đề: "${spec.seed}".`, { italic: true })], align: 'center' });

  plan.parts.forEach(({ part, items }, pi) => {
    if (!items.length) return;
    blocks.push({ type: 'heading', level: 2, runs: [t(`PHẦN ${ROMAN[pi]}. ${TYPE_LABELS[part.type]}`)] });
    if (part.type === 'true_false') blocks.push({ type: 'paragraph', runs: rich(tfScoringNote(spec, part.pointsPerQuestion)) });
    else if (part.type !== 'essay') blocks.push({ type: 'paragraph', runs: rich(`Mỗi câu đúng được ${fmtNum(part.pointsPerQuestion)} điểm.`) });
    if (part.type === 'essay') {
      blocks.push({ type: 'paragraph', runs: [t('Lời giải mẫu và thang điểm từng ý: xem mục Hướng dẫn giải chi tiết bên dưới.', { italic: true })] });
      return;
    }
    for (const v of exam.versions) {
      const qs = v.parts[pi]!.questions;
      if (part.type === 'mcq') {
        // Bảng ngang: tối đa 12 câu mỗi hàng; mọi hàng cùng số cột để thẳng cột
        const cols = Math.min(12, qs.length);
        const rows: Block[] = [];
        for (let i = 0; i < qs.length; i += cols) {
          const chunk = qs.slice(i, i + cols);
          const pad = (cs: Cell[]) => [...cs, ...range(cols - chunk.length).map((): Cell => ({ blocks: [] }))];
          rows.push({
            type: 'table',
            headerRows: 1,
            widths: [12, ...range(cols).map(() => 88 / cols)],
            rows: [
              [cell([{ type: 'paragraph', runs: [b('Câu')], align: 'center' }], 'EDEDED'), ...pad(chunk.map((q) => cell([{ type: 'paragraph', runs: [b(String(q.number))], align: 'center' }], 'EDEDED')))],
              [cell([{ type: 'paragraph', runs: [b('Đáp án')], align: 'center' }]), ...pad(chunk.map((q) => cell([{ type: 'paragraph', runs: [t(answerOf(q))], align: 'center' }])))],
            ],
          });
        }
        blocks.push({ type: 'paragraph', runs: [b(`Mã đề ${v.code}`)], keepNext: true, spaceAfterPt: 2 }, ...rows);
      } else {
        blocks.push({ type: 'paragraph', runs: [b(`Mã đề ${v.code}`)], keepNext: true, spaceAfterPt: 2 });
        blocks.push({
          type: 'table',
          headerRows: 1,
          widths: [14, 86],
          rows: [[cell('Câu', 'EDEDED'), cell('Đáp án', 'EDEDED')], ...qs.map((q) => [cell(String(q.number)), cell([{ type: 'paragraph' as const, runs: rich(answerOf(q)) }])])],
        });
      }
    }
  });

  // Hướng dẫn giải chi tiết theo mã đề đầu tiên (các mã khác chỉ khác thứ tự).
  const first = exam.versions[0]!;
  blocks.push({ type: 'heading', level: 2, runs: [t(`HƯỚNG DẪN GIẢI CHI TIẾT (theo mã đề ${first.code})`)] });
  for (const { part, questions } of first.parts)
    for (const vq of questions) {
      const q = vq.question;
      blocks.push({ type: 'paragraph', runs: [b(`Câu ${vq.number}. `), ...(part.type === 'essay' ? [] : [t('Đáp án: '), ...rich(answerOf(vq))])], keepNext: true, spaceAfterPt: 2 });
      if (q.type === 'essay') {
        blocks.push({ type: 'paragraph', runs: [t('Lời giải mẫu: ', { italic: true }), ...rich(q.sampleAnswer)], align: 'both' });
        blocks.push({
          type: 'table',
          headerRows: 1,
          widths: [80, 20],
          rows: [[cell('Nội dung chấm', 'EDEDED'), cell('Điểm', 'EDEDED')], ...q.rubric.map((r) => [cell(r.criterion), cell([{ type: 'paragraph' as const, runs: [t(fmtNum(r.points))], align: 'center' as const }])])],
        });
      }
      if (q.explanation) blocks.push({ type: 'paragraph', runs: [t('Giải thích: ', { italic: true }), ...rich(q.explanation)], align: 'both' });
    }

  blocks.push({ type: 'pageBreak' }, { type: 'heading', level: 2, runs: [t('MA TRẬN ĐỀ (theo câu thực tế đã chọn)')] }, ...matrixBlocks(plan));
  return { title: `Đáp án – ${spec.examName} – ${spec.subject} ${spec.grade}`, subject: spec.subject, blocks, footer: 'Đáp án', pageNumbers: true };
}
