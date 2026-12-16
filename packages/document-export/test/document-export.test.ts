import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Question } from '@edu/ai-engine';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  answerKeyDocModel,
  answerOf,
  buildExam,
  examDocModel,
  h,
  hasPositionalOptions,
  latexToOmml,
  lessonPlanDocModel,
  p,
  paragraphs,
  planExam,
  rich,
  seededRng,
  toDocx,
  toHtml,
  type BankItem,
  type ExamSpec,
} from '../src/index.js';
import { buildKatexInlineCss, inlineKatexCss } from '../src/node.js';
import { parseXml } from '../src/xml.js';

const wellFormed = (xml: string) => expect(() => parseXml(xml)).not.toThrow();

describe('latexToOmml', () => {
  it('phân số, căn, mũ là cấu trúc OMML gốc (không phải ảnh)', () => {
    const o = latexToOmml('x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}');
    expect(o.error).toBeUndefined();
    expect(o.xml).toMatch(/^<m:oMath>/);
    expect(o.xml).toContain('<m:f>');
    expect(o.xml).toContain('<m:rad>');
    expect(o.xml).toContain('<m:sSup>');
    wellFormed(o.xml);
  });
  it('công thức khối nằm trong m:oMathPara', () => {
    expect(latexToOmml('a+b', true).xml).toMatch(/^<m:oMathPara>/);
  });
  it('tổng/tích phân có cận, thân dừng trước dấu bằng', () => {
    const o = latexToOmml('\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}');
    expect(o.xml).toContain('<m:nary>');
    expect(o.xml).toContain('m:val="∑"');
    const body = /<m:e>(.*?)<\/m:e><\/m:nary>/.exec(o.xml)?.[1] ?? '';
    expect(body).not.toContain('">=</m:t>');
    expect(o.xml).toContain('">=</m:t>');
    const it2 = latexToOmml('\\int_0^1 x^2\\,dx = \\frac13');
    expect(it2.xml).toContain('m:val="∫"');
  });
  it('trị tuyệt đối, hệ phương trình, ma trận, vectơ', () => {
    expect(latexToOmml('\\left| x-1 \\right|').xml).toContain('<m:begChr m:val="|"/>');
    expect(latexToOmml('\\begin{cases} x+y=3 \\\\ x-y=1 \\end{cases}').xml).toContain('<m:eqArr>');
    expect(latexToOmml('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}').xml).toContain('<m:m>');
    expect(latexToOmml('\\vec{AB}').xml).toContain('<m:acc>');
  });
  it('chữ tiếng Việt trong \\text giữ nguyên dấu và gộp thành một đoạn', () => {
    const o = latexToOmml('\\Delta>0 \\Rightarrow \\text{có hai nghiệm phân biệt}');
    expect(o.xml).toContain('có hai nghiệm phân biệt');
  });
  it('LaTeX sai cú pháp → báo lỗi, không sinh XML hỏng', () => {
    const o = latexToOmml('\\frac{1}{');
    expect(o.error).toBeTruthy();
  });
  it('ký tự đặc biệt XML được thoát', () => {
    const o = latexToOmml('a < b \\land c > d');
    wellFormed(o.xml);
    expect(o.xml).toContain('&lt;');
  });
});

describe('rich / paragraphs', () => {
  it('tách chữ và công thức', () => {
    expect(rich('Cho $x^2$ và\ndòng 2')).toEqual([
      { t: 'text', text: 'Cho ' },
      { t: 'math', latex: 'x^2' },
      { t: 'text', text: ' và' },
      { t: 'br' },
      { t: 'text', text: 'dòng 2' },
    ]);
  });
  it('$$..$$ đứng riêng thành khối công thức', () => {
    expect(paragraphs('Ta có:\n\n$$a^2+b^2=c^2$$\n\nVậy')).toEqual([
      { type: 'paragraph', runs: [{ t: 'text', text: 'Ta có:' }] },
      { type: 'math', latex: 'a^2+b^2=c^2' },
      { type: 'paragraph', runs: [{ t: 'text', text: 'Vậy' }] },
    ]);
  });
});

const PNG_1x1 = Uint8Array.from(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'),
);

describe('toDocx', () => {
  it('gói OOXML hợp lệ: A4, lề, phông, công thức OMML, ảnh, danh sách, chân trang', async () => {
    const r = await toDocx({
      title: 'Thử <&>',
      footer: 'Đề 101',
      blocks: [
        h(1, 'Tiêu đề $x$'),
        p('Phương trình $ax^2+bx+c=0$ với <script>'),
        { type: 'math', latex: '\\frac{1}{2}' },
        { type: 'list', ordered: true, items: [rich('a')] },
        { type: 'list', ordered: true, items: [rich('b')] },
        { type: 'table', headerRows: 1, rows: [[{ blocks: [p('Câu')], shade: 'D9E2F3' }], [{ blocks: [p('1')] }]] },
        { type: 'image', png: PNG_1x1, widthCm: 2, heightCm: 2, alt: 'hình' },
        p('Lỗi $\\frac{1}{$'),
      ],
    });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('\\frac{1}{');
    const zip = await JSZip.loadAsync(r.data);
    const doc = await zip.file('word/document.xml')!.async('string');
    wellFormed(doc);
    expect(doc).toContain('<w:pgSz w:w="11906" w:h="16838"/>');
    expect(doc).toContain('w:left="1701"');
    expect(doc).toContain('<m:oMath>');
    expect(doc).toContain('<m:oMathPara>');
    expect(doc).toContain('&lt;script&gt;');
    expect(doc).toContain('<w:numId w:val="2"/>');
    expect(doc).toContain('<w:numId w:val="3"/>');
    expect(doc).toContain('r:embed="rIdImg1"');
    expect(doc).toContain('C00000'); // công thức lỗi giữ dạng chữ màu đỏ
    expect(zip.file('word/media/image1.png')).toBeTruthy();
    const styles = await zip.file('word/styles.xml')!.async('string');
    expect(styles).toContain('Times New Roman');
    expect(styles).toContain('w:val="vi-VN"');
    const footer = await zip.file('word/footer1.xml')!.async('string');
    expect(footer).toContain('Đề 101');
    expect(footer).toContain('PAGE');
    for (const f of ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/numbering.xml', 'word/settings.xml', 'docProps/core.xml'])
      wellFormed(await zip.file(f)!.async('string'));
    expect(await zip.file('docProps/core.xml')!.async('string')).toContain('Thử &lt;&amp;&gt;');
  });
});

describe('toHtml', () => {
  it('KaTeX + MathML, thoát HTML, khổ A4', () => {
    const r = toHtml({ title: 'T', blocks: [p('<img src=x onerror=alert(1)> $\\sqrt{2}$'), { type: 'math', latex: '\\frac{1}{' }] });
    expect(r.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(r.html).not.toContain('<img src=x');
    expect(r.html).toContain('class="katex"');
    expect(r.html).toContain('<math');
    expect(r.html).toContain('@page{size:A4;margin:2cm 2cm 2cm 3cm}');
    expect(r.html).toContain("default-src 'none'");
    expect(r.warnings).toHaveLength(1);
    expect(toHtml({ title: 'T', blocks: [] }, { mode: 'screen' }).html).toContain('<main class="page">');
  });
  it('CSS KaTeX tự chứa phông WOFF2', () => {
    const css = buildKatexInlineCss();
    expect(css).toContain('data:font/woff2;base64,');
    expect(css).not.toMatch(/url\(fonts\//);
    expect(inlineKatexCss('@font-face{font-family:X;src:url(fonts/A.woff2) format("woff2"),url(fonts/A.woff) format("woff")}', () => new Uint8Array([1, 2, 3]))).toBe(
      '@font-face{font-family:X;src:url(data:font/woff2;base64,AQID) format("woff2")}',
    );
  });
});

// ---------- Tạo đề ----------

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const mcq = (chapter: string, level: Question['level'], k: number, options = [`Đúng ${k}`, `Sai ${k}a`, `Sai ${k}b`, `Sai ${k}c`]): BankItem => ({
  id: id(),
  chapter,
  question: { type: 'mcq', level, stem: `Câu hỏi ${chapter} ${level} số ${k}: tính $${k}+1$`, options, answerIndex: 0, explanation: `Vì $${k}+1=${k + 1}$` },
});
const tf = (k: number): BankItem => ({
  id: id(),
  chapter: 'C1',
  question: {
    type: 'true_false',
    level: 'thong_hieu',
    stem: `Cho hàm số số ${k}.`,
    explanation: '',
    statements: [
      { text: 'ý 1', correct: true },
      { text: 'ý 2', correct: false },
      { text: 'ý 3', correct: true },
      { text: 'ý 4', correct: false },
    ],
  },
});
const sa = (k: number): BankItem => ({ id: id(), chapter: 'C2', question: { type: 'short_answer', level: 'van_dung', stem: `Tính ${k}*2`, answer: String(k * 2), explanation: '' } });
const essay = (k: number): BankItem => ({
  id: id(),
  chapter: 'C2',
  question: { type: 'essay', level: 'van_dung_cao', stem: `Chứng minh ${k}`, points: 1, explanation: '', rubric: [{ criterion: 'Lập luận', points: 1 }], sampleAnswer: 'Lời giải' },
});

const bank: BankItem[] = [
  ...Array.from({ length: 10 }, (_, k) => mcq('C1', 'nhan_biet', k)),
  ...Array.from({ length: 10 }, (_, k) => mcq('C2', 'thong_hieu', 100 + k)),
  mcq('C2', 'thong_hieu', 999, ['Phương án 1', 'Phương án 2', 'Cả A và B đều đúng', 'Tất cả các đáp án trên']),
  ...Array.from({ length: 4 }, (_, k) => tf(k)),
  ...Array.from({ length: 6 }, (_, k) => sa(k + 1)),
  essay(1),
];

const spec: ExamSpec = {
  examName: 'Kiểm tra giữa kì I',
  subject: 'Toán',
  grade: 12,
  durationMinutes: 90,
  authority: ['SỞ GD&ĐT', 'TRƯỜNG THPT'],
  codes: 4,
  seed: 'gk1-2026',
  parts: [
    {
      type: 'mcq',
      pointsPerQuestion: 0.25,
      rows: [
        { chapter: 'C1', level: 'nhan_biet', count: 6 },
        { chapter: 'C2', level: 'thong_hieu', count: 6 },
      ],
    },
    { type: 'true_false', pointsPerQuestion: 1, rows: [{ chapter: '', level: 'thong_hieu', count: 4 }] },
    { type: 'short_answer', pointsPerQuestion: 0.5, rows: [{ chapter: 'C2', level: 'van_dung', count: 6 }] },
  ],
};

describe('tạo đề theo ma trận', () => {
  it('đủ câu: tổng 10 điểm, 4 mã đề, cùng bộ câu, thứ tự khác nhau, tất định theo hạt giống', () => {
    const plan = planExam(bank, spec);
    expect(plan.shortages).toEqual([]);
    expect(plan.totalPoints).toBe(10);
    expect(plan.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const exam = buildExam(plan);
    expect(exam.versions.map((v) => v.code)).toEqual(['101', '102', '103', '104']);
    const ids = (v: (typeof exam.versions)[number]) => v.parts.flatMap((p) => p.questions.map((q) => q.bankId));
    const sets = exam.versions.map((v) => [...ids(v)].sort().join());
    expect(new Set(sets).size).toBe(1);
    expect(new Set(exam.versions.map((v) => ids(v).join())).size).toBe(4);
    // Không trùng câu, phần nào đúng dạng phần đó
    expect(new Set(ids(exam.versions[0]!)).size).toBe(22);
    for (const v of exam.versions) v.parts.forEach((p, i) => p.questions.forEach((q) => expect(q.question.type).toBe(spec.parts[i]!.type)));
    // Đánh số liên tục 1..22 qua các phần
    expect(exam.versions[0]!.parts.flatMap((p) => p.questions.map((q) => q.number))).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    // Tất định
    const again = buildExam(planExam(bank, spec));
    expect(again.versions.map((v) => ids(v).join())).toEqual(exam.versions.map((v) => ids(v).join()));
    expect(again.versions[2]!.parts[0]!.questions.map((q) => q.optionOrder)).toEqual(exam.versions[2]!.parts[0]!.questions.map((q) => q.optionOrder));
    // Hạt giống khác → đề khác
    const other = buildExam(planExam(bank, { ...spec, seed: 'khac' }));
    expect(other.versions.map((v) => ids(v).join())).not.toEqual(exam.versions.map((v) => ids(v).join()));
  });

  it('đáp án sau khi trộn phương án vẫn trỏ đúng phương án đúng gốc', () => {
    const exam = buildExam(planExam(bank, spec));
    let moved = 0;
    for (const v of exam.versions)
      for (const q of v.parts[0]!.questions) {
        const mq = q.question as Extract<Question, { type: 'mcq' }>;
        const letter = answerOf(q);
        const shownIndex = 'ABCD'.indexOf(letter);
        expect(mq.options[q.optionOrder![shownIndex]!]).toBe(mq.options[mq.answerIndex]);
        if (letter !== 'A') moved++;
      }
    expect(moved).toBeGreaterThan(10); // phương án đúng không luôn ở A
  });

  it('phương án phụ thuộc vị trí ("Cả A và B", "Tất cả...") không bị trộn', () => {
    const pos = bank.find((b) => b.question.type === 'mcq' && b.question.stem.includes('999'))!;
    expect(hasPositionalOptions(pos.question as Extract<Question, { type: 'mcq' }>)).toBe(true);
    const exam = buildExam(planExam([...bank.filter((b) => b.chapter !== 'C2' || b.question.type !== 'mcq'), pos], { ...spec, parts: [{ type: 'mcq', pointsPerQuestion: 1, rows: [{ chapter: 'C2', level: 'thong_hieu', count: 1 }] }] }));
    for (const v of exam.versions) expect(v.parts[0]!.questions[0]!.optionOrder).toEqual([0, 1, 2, 3]);
  });

  it('thiếu câu → báo thiếu cụ thể, không tạo đề', () => {
    const plan = planExam(bank, { ...spec, parts: [{ type: 'mcq', pointsPerQuestion: 0.25, rows: [{ chapter: 'C1', level: 'van_dung', count: 3 }] }] });
    expect(plan.shortages).toEqual([{ part: 0, type: 'mcq', chapter: 'C1', level: 'van_dung', needed: 3, available: 0 }]);
    expect(() => buildExam(plan)).toThrow(/không đủ/);
  });

  it('câu hỏi lỗi nhất quán (đáp án ngoài phạm vi) → chặn tạo đề', () => {
    const bad: BankItem = { id: id(), chapter: 'X', question: { type: 'mcq', level: 'nhan_biet', stem: 'Lỗi', options: ['a', 'b', 'c', 'd'], answerIndex: 7, explanation: '' } };
    const plan = planExam([bad], { ...spec, parts: [{ type: 'mcq', pointsPerQuestion: 10, rows: [{ chapter: 'X', level: 'nhan_biet', count: 1 }] }] });
    expect(plan.issues.some((i) => i.severity === 'error' && i.questionId === bad.id)).toBe(true);
    expect(() => buildExam(plan)).toThrow(/lỗi nhất quán/);
  });

  it('tổng điểm khác 10 → cảnh báo; Đúng/Sai trộn ý giữ đáp án đúng', () => {
    const plan = planExam(bank, { ...spec, shuffleStatements: true, parts: [{ type: 'true_false', pointsPerQuestion: 1, rows: [{ chapter: '', level: 'thong_hieu', count: 4 }] }] });
    expect(plan.issues.some((i) => i.message.includes('Tổng điểm của đề là 4'))).toBe(true);
    const exam = buildExam(plan);
    for (const v of exam.versions)
      for (const q of v.parts[0]!.questions) {
        const tq = q.question as Extract<Question, { type: 'true_false' }>;
        const marks = answerOf(q).split(/\s+/).filter((x) => x === 'Đ' || x === 'S');
        q.statementOrder!.forEach((orig, i) => expect(marks[i]).toBe(tq.statements[orig]!.correct ? 'Đ' : 'S'));
      }
  });

  it('tài liệu đề và đáp án xuất được DOCX/HTML hợp lệ', async () => {
    const exam = buildExam(planExam([...bank], { ...spec, parts: [...spec.parts, { type: 'essay', pointsPerQuestion: 1, rows: [{ chapter: '', level: 'van_dung_cao', count: 1 }] }] }));
    const v = exam.versions[1]!;
    const doc = examDocModel(exam, v);
    const html = toHtml(doc).html;
    expect(html).toContain('Mã đề 102');
    expect(html).toContain('PHẦN I.');
    expect(html).toContain('PHẦN IV.');
    expect(html).toContain('HẾT');
    const key = answerKeyDocModel(exam);
    const keyHtml = toHtml(key);
    expect(keyHtml.warnings).toEqual([]);
    expect(keyHtml.html).toContain('ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM');
    expect(keyHtml.html).toContain('đúng 1 ý được 0,1 điểm');
    expect(keyHtml.html).toContain('MA TRẬN ĐỀ');
    for (const vv of exam.versions) expect(keyHtml.html).toContain(`Mã đề ${vv.code}`);
    const d = await toDocx(doc);
    expect(d.warnings).toEqual([]);
    const xml = await (await JSZip.loadAsync(d.data)).file('word/document.xml')!.async('string');
    wellFormed(xml);
    expect(xml).toContain('Mã đề 102');
  });

  it('seededRng tất định trong [0,1)', () => {
    const a = seededRng('x');
    const b = seededRng('x');
    const xs = Array.from({ length: 100 }, () => a());
    expect(xs).toEqual(Array.from({ length: 100 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

describe('giáo án', () => {
  it('đủ các phần theo CV 5512', () => {
    const act = { name: 'Khởi động', objective: 'Gợi mở', content: 'Câu hỏi $x^2$', product: 'Câu trả lời', organization: [{ step: 'Chuyển giao', teacher: 'GV hỏi', students: 'HS nghe' }], durationMinutes: 5 };
    const doc = lessonPlanDocModel(
      {
        title: 'Hàm số bậc hai',
        objectives: { knowledge: ['Biết đồ thị'], competencies: ['Tư duy'], qualities: ['Chăm chỉ'] },
        materials: { teacher: ['Máy chiếu'], students: ['SGK'] },
        activities: { warmUp: act, knowledge: [act, act], practice: act, application: act },
        worksheet: [{ question: 'Vẽ $y=x^2$', answer: 'Parabol' }],
        differentiatedExercises: [{ level: 'kha', task: 'Bài 1', answer: 'Đáp số' }],
        assessment: [{ criterion: 'Đúng', method: 'Quan sát', tool: 'Phiếu' }],
        interactiveQuestions: [],
        assumptions: ['Lớp 40 HS'],
      },
      { subject: 'Toán', grade: 10, topic: 'Hàm số', periods: 2 },
    );
    const html = toHtml(doc).html;
    for (const s of ['KẾ HOẠCH BÀI DẠY', 'I. MỤC TIÊU', 'II. THIẾT BỊ', 'III. TIẾN TRÌNH', 'Hoạt động 2.2', 'Hoạt động 4 (Vận dụng)', 'PHIẾU HỌC TẬP', 'Giả thiết AI', 'ĐÁP ÁN PHIẾU'])
      expect(html).toContain(s);
  });
});

// Kiểm tra mở bằng trình xử lý văn bản thật (LibreOffice) khi máy có cài; CI không có thì bỏ qua.
const soffice = (() => {
  try {
    execFileSync('soffice', ['--version'], { stdio: 'ignore', timeout: 30000 });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!soffice)('LibreOffice mở được DOCX', () => {
  it('chuyển DOCX → ODT giữ chữ và công thức', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'edu-docx-'));
    try {
      const r = await toDocx({ title: 'LO', blocks: [p('Nghiệm của phương trình là $x=\\frac{1}{2}$'), { type: 'math', latex: '\\sqrt{x^2+1}' }] });
      writeFileSync(join(dir, 'a.docx'), r.data);
      execFileSync('soffice', ['--headless', `-env:UserInstallation=file://${dir}/profile`, '--convert-to', 'odt', '--outdir', dir, join(dir, 'a.docx')], { timeout: 120000, stdio: 'ignore' });
      const odt = await JSZip.loadAsync(readFileSync(join(dir, 'a.odt')));
      const content = await odt.file('content.xml')!.async('string');
      expect(content).toContain('Nghiệm của phương trình là');
      // Mỗi công thức OMML được LibreOffice nhận thành một đối tượng công thức (StarMath)
      const objects = Object.keys(odt.files).filter((f) => /^Object \d+\/content\.xml$/.test(f));
      expect(objects.length).toBe(2);
      const maths = await Promise.all(objects.map((f) => odt.file(f)!.async('string')));
      expect(maths.join('\n')).toMatch(/over|sqrt/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180000);
});
