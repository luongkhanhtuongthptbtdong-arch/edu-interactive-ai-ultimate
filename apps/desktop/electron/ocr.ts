import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';

/** Ngôn ngữ OCR có sẵn trong bộ cài (dữ liệu tessdata_best_int, Apache-2.0). */
export const OCR_LANGS = ['vie', 'eng'] as const;
export type OcrLang = (typeof OCR_LANGS)[number];

export interface OcrPaths {
  /** Thư mục chứa ocr-worker.cjs, tesseract-core-simd-lstm.{js,wasm} và lang/*.traineddata.gz */
  dir: string;
  cacheDir: string;
}

export interface OcrResult {
  text: string;
  /** Độ tin cậy trung bình 0–100 do Tesseract tự đánh giá. */
  confidence: number;
  langs: OcrLang[];
  ms: number;
  lowConfidenceWords: number;
}

/**
 * OCR ngoại tuyến bằng Tesseract (WASM) chạy trong worker_threads.
 * Giữ worker 2 phút sau lần dùng cuối để lần quét kế tiếp nhanh, rồi giải phóng bộ nhớ.
 * Giới hạn: nhận dạng tốt chữ in rõ; chữ viết tay và công thức toán phức tạp thường sai — dùng "Ảnh → bài toán (AI)".
 */
export class OcrService {
  private worker: Promise<Worker> | null = null;
  private workerLangs = '';
  private idle: NodeJS.Timeout | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private paths: OcrPaths) {}

  available(): { ok: boolean; reason?: string } {
    const need = ['ocr-worker.cjs', 'tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm', ...OCR_LANGS.map((l) => `lang/${l}.traineddata.gz`)];
    const missing = need.filter((f) => !existsSync(join(this.paths.dir, f)));
    return missing.length ? { ok: false, reason: `Thiếu tệp OCR: ${missing.join(', ')}` } : { ok: true };
  }

  private async getWorker(langs: OcrLang[]): Promise<Worker> {
    const key = langs.join('+');
    if (this.worker && this.workerLangs === key) return this.worker;
    await this.terminate();
    const a = this.available();
    if (!a.ok) throw new Error(a.reason);
    mkdirSync(this.paths.cacheDir, { recursive: true });
    process.env.EDU_OCR_CORE_DIR = this.paths.dir; // worker_threads kế thừa biến môi trường
    this.workerLangs = key;
    this.worker = createWorker(langs, OEM.LSTM_ONLY, {
      workerPath: join(this.paths.dir, 'ocr-worker.cjs'),
      langPath: join(this.paths.dir, 'lang'),
      cachePath: this.paths.cacheDir,
      gzip: true,
      logger: () => undefined,
      errorHandler: () => undefined,
    });
    this.worker.catch(() => {
      this.worker = null;
    });
    return this.worker;
  }

  /** Nhận dạng một ảnh (PNG/JPEG đã giải mã sẵn). Các yêu cầu được xếp hàng tuần tự. */
  recognize(image: Buffer, langs: OcrLang[] = ['vie', 'eng']): Promise<OcrResult> {
    const run = async (): Promise<OcrResult> => {
      if (this.idle) clearTimeout(this.idle);
      const t0 = Date.now();
      const w = await this.getWorker(langs);
      await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' });
      const r = await w.recognize(image, {}, { text: true, blocks: true });
      let low = 0;
      for (const b of r.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const wd of l.words) if (wd.confidence < 60) low++;
      this.idle = setTimeout(() => void this.terminate(), 120_000);
      this.idle.unref();
      return {
        text: r.data.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
        confidence: Math.round(r.data.confidence),
        langs,
        ms: Date.now() - t0,
        lowConfidenceWords: low,
      };
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async terminate() {
    const w = this.worker;
    this.worker = null;
    this.workerLangs = '';
    if (w) await w.then((x) => x.terminate()).catch(() => undefined);
  }
}
