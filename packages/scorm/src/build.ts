import JSZip from 'jszip';
import { makeRightOrder, revealAnswer, type Question } from '@edu/ai-engine';
import { mathTextHtml, slideHtml, slideImageIds, SLIDE_CSS } from '@edu/document-export';
import { manifest12, manifest2004, SCHEMA_FILES } from './manifest.js';
import { SCORM_QUESTION_TYPES, scormInputSchema, type ScormInput, type ScormSpec } from './schema.js';

/** Tài nguyên tĩnh cần để đóng gói (đọc từ đĩa bằng loadScormAssets() trong '@edu/scorm/node'). */
export interface ScormAssets {
  /** CSS KaTeX đã nhúng phông (data URI). */
  katexCss: string;
  playerJs: string;
  playerCss: string;
  /** Nội dung các tệp XSD theo phiên bản, khóa = đường dẫn trong SCHEMA_FILES. */
  schemas: Record<'1.2' | '2004', Record<string, string | Uint8Array>>;
}

export interface ScormBuildOptions {
  /** Ảnh slide: imageId -> data URL (image/png|jpeg|gif|webp). */
  images?: ReadonlyMap<string, string>;
  /** Tạo hoán vị cột phải câu ghép đôi (mặc định ngẫu nhiên). */
  rng?: () => number;
  /** Định danh manifest (mặc định sinh ngẫu nhiên). */
  identifier?: string;
}

export interface ScormBuildResult {
  zip: Uint8Array;
  fileName: string;
  /** Danh sách tệp trong gói. */
  files: string[];
  /** Cảnh báo cho giáo viên (câu bị loại, ảnh thiếu...). */
  warnings: string[];
  slideCount: number;
  questionCount: number;
}

type AutoQuestion = Exclude<Question, { type: 'essay' }>;

const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

/** Tên tệp an toàn từ tiêu đề (bỏ dấu tiếng Việt). */
export function safeFileName(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'bai-hoc';
}

function dataUrlToBytes(url: string): { ext: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!m) return null;
  return { ext: MIME_EXT[m[1]!]!, bytes: Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0)) };
}

/** Đáp án + nội dung hiển thị của một câu, đã biên dịch HTML (KaTeX) lúc đóng gói. */
function compileQuestion(q: AutoQuestion, points: number, rng: () => number) {
  switch (q.type) {
    case 'mcq':
      return {
        type: q.type,
        points,
        html: { stem: mathTextHtml(q.stem), options: q.options.map(mathTextHtml) },
        key: { answer: q.answerIndex },
        answerHtml: mathTextHtml(revealAnswer(q).text),
        explanationHtml: q.explanation ? mathTextHtml(q.explanation) : '',
      };
    case 'true_false':
      return {
        type: q.type,
        points,
        html: { stem: mathTextHtml(q.stem), statements: q.statements.map((s) => mathTextHtml(s.text)) },
        key: { values: q.statements.map((s) => s.correct) },
        answerHtml: mathTextHtml(revealAnswer(q).text),
        explanationHtml: q.explanation ? mathTextHtml(q.explanation) : '',
      };
    case 'short_answer':
      return {
        type: q.type,
        points,
        html: { stem: mathTextHtml(q.stem) },
        key: { answer: q.answer },
        answerHtml: mathTextHtml(q.answer),
        explanationHtml: q.explanation ? mathTextHtml(q.explanation) : '',
      };
    case 'fill_blank':
      return {
        type: q.type,
        points,
        html: { stem: mathTextHtml(q.stem), blanks: q.answers.length },
        key: { answers: q.answers },
        answerHtml: mathTextHtml(revealAnswer(q).text),
        explanationHtml: q.explanation ? mathTextHtml(q.explanation) : '',
      };
    case 'matching': {
      const order = makeRightOrder(q.pairs.length, rng);
      return {
        type: q.type,
        points,
        html: { stem: mathTextHtml(q.stem), left: q.pairs.map((p) => mathTextHtml(p.left)), right: order.map((i) => mathTextHtml(q.pairs[i]!.right)) },
        key: { order },
        answerHtml: mathTextHtml(revealAnswer(q, order).text),
        explanationHtml: q.explanation ? mathTextHtml(q.explanation) : '',
      };
    }
  }
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function indexHtml(title: string): string {
  // CSP: chỉ tài nguyên trong gói; 'unsafe-inline' cho style vì KaTeX dùng thuộc tính style.
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:">
<title>${escHtml(title)}</title>
<link rel="stylesheet" href="assets/katex.css">
<link rel="stylesheet" href="assets/slides.css">
<link rel="stylesheet" href="assets/player.css">
</head>
<body>
<div id="app"><noscript>Bài học cần bật JavaScript.</noscript></div>
<script src="assets/content.js"></script>
<script src="assets/player.js"></script>
</body>
</html>
`;
}

/**
 * Đóng gói SCORM (1.2 hoặc 2004 3rd Edition) từ bài trình chiếu + bài kiểm tra.
 * Gói gồm imsmanifest.xml, các XSD chuẩn, index.html và tài nguyên tương đối — không cần mạng khi chạy.
 */
export async function buildScorm(input: ScormInput, assets: ScormAssets, opts: ScormBuildOptions = {}): Promise<ScormBuildResult> {
  const spec: ScormSpec = scormInputSchema.parse(input);
  const rng = opts.rng ?? Math.random;
  const warnings: string[] = [];
  const zip = new JSZip();
  const contentFiles: string[] = [];
  const add = (path: string, data: string | Uint8Array) => {
    zip.file(path, data);
    contentFiles.push(path);
  };

  // --- Slide ---
  const slides: { html: string }[] = [];
  if (spec.deck) {
    const deck = spec.deck;
    const imagePaths = new Map<string, string>();
    deck.slides.forEach((s, i) => {
      // Ảnh bố cục (ảnh + nội dung, ảnh toàn trang) và ảnh đặt tự do: chép vào gói, slide trỏ tới đường dẫn tương đối.
      const local = new Map<string, string>();
      for (const id of slideImageIds(s)) {
        let src = imagePaths.get(id) ?? null;
        if (!src) {
          const url = opts.images?.get(id);
          const img = url ? dataUrlToBytes(url) : null;
          if (img) {
            src = `images/${imagePaths.size + 1}.${img.ext}`;
            imagePaths.set(id, src);
            add(src, img.bytes);
          } else warnings.push(`Slide ${i + 1}: không đọc được ảnh nên slide hiển thị "Không tải được ảnh".`);
        }
        if (src) local.set(id, src);
      }
      const src = s.imageId ? (local.get(s.imageId) ?? null) : null;
      slides.push({ html: slideHtml(s, deck.theme, { number: s.layout === 'picture' || s.layout === 'blank' ? undefined : i + 1, total: deck.slides.length, imageSrc: src, images: local, reveal: false }) });
    });
  }

  // --- Bài kiểm tra ---
  let quiz: { title: string; passPercent: number; showAnswers: boolean; allowRetry: boolean; questions: ReturnType<typeof compileQuestion>[] } | null = null;
  if (spec.quiz) {
    const qs: ReturnType<typeof compileQuestion>[] = [];
    spec.quiz.questions.forEach(({ question, points }, i) => {
      if (!(SCORM_QUESTION_TYPES as readonly string[]).includes(question.type)) {
        warnings.push(`Câu ${i + 1} (tự luận) bị bỏ qua: gói SCORM chỉ chứa câu chấm tự động được.`);
        return;
      }
      const p = points ?? question.points ?? 1;
      qs.push(compileQuestion(question as AutoQuestion, p, rng));
    });
    if (qs.length === 0) throw new Error('Bài kiểm tra không còn câu nào chấm tự động được (tự luận không đưa vào gói SCORM).');
    if (qs.reduce((s, q) => s + q.points, 0) <= 0) throw new Error('Tổng điểm bài kiểm tra phải lớn hơn 0.');
    quiz = { title: spec.quiz.title, passPercent: spec.quiz.passPercent, showAnswers: spec.quiz.showAnswers, allowRetry: spec.quiz.allowRetry, questions: qs };
    warnings.push('Đáp án nằm trong mã của gói để chấm ngay trên trình duyệt: không dùng gói này cho bài thi cần giữ bí mật đề/đáp án.');
  }

  const content = { version: spec.version, title: spec.title, slides, quiz };
  add('index.html', indexHtml(spec.title));
  add('assets/content.js', `window.EDU_SCORM = ${JSON.stringify(content)};\n`);
  add('assets/player.js', assets.playerJs);
  add('assets/player.css', assets.playerCss);
  add('assets/slides.css', SLIDE_CSS);
  add('assets/katex.css', assets.katexCss);

  // --- XSD + manifest ---
  const schemaSet = assets.schemas[spec.version];
  for (const f of SCHEMA_FILES[spec.version]) {
    const data = schemaSet[f];
    if (data === undefined) throw new Error(`Thiếu tệp lược đồ ${f}`);
    zip.file(f, data);
  }
  const identifier = opts.identifier ?? `EDU-${Date.now().toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`;
  const m = {
    version: spec.version,
    identifier,
    title: spec.title,
    description: spec.description,
    files: contentFiles,
    masteryPercent: quiz ? quiz.passPercent : null,
  };
  zip.file('imsmanifest.xml', spec.version === '1.2' ? manifest12(m) : manifest2004(m));

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return {
    zip: bytes,
    fileName: `${safeFileName(spec.title)}-scorm${spec.version === '1.2' ? '12' : '2004'}.zip`,
    files: ['imsmanifest.xml', ...SCHEMA_FILES[spec.version], ...contentFiles],
    warnings,
    slideCount: slides.length,
    questionCount: quiz?.questions.length ?? 0,
  };
}
