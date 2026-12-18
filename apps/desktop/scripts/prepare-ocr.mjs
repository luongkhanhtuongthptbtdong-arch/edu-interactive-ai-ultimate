// Sao chép lõi Tesseract (WASM) và dữ liệu ngôn ngữ vào ocr-dist/ để đóng gói ngoài asar.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'ocr-dist');
const require = createRequire(join(here, '..', 'package.json'));
const coreDir = dirname(require.resolve('tesseract.js-core/package.json', { paths: [dirname(require.resolve('tesseract.js/package.json'))] }));
mkdirSync(join(out, 'lang'), { recursive: true });
for (const f of ['tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm', 'LICENSE']) copyFileSync(join(coreDir, f), join(out, f === 'LICENSE' ? 'LICENSE-tesseract-core.txt' : f));
for (const lang of ['vie', 'eng']) {
  const dir = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
  copyFileSync(join(dir, '4.0.0_best_int', `${lang}.traineddata.gz`), join(out, 'lang', `${lang}.traineddata.gz`));
}
console.log('OCR resources ->', out);
