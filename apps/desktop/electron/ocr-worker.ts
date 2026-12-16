/**
 * Worker OCR (worker_threads) — đóng gói riêng thành resources/ocr/ocr-worker.cjs.
 * Nạp lõi Tesseract (WASM) từ thư mục tài nguyên của ứng dụng, KHÔNG tải gì từ Internet.
 */
import { parentPort } from 'node:worker_threads';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { access, readFile, unlink, writeFile } from 'node:fs';
import { gunzipSync } from 'node:zlib';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- mã worker của tesseract.js (CommonJS, không có kiểu)
import worker from 'tesseract.js/src/worker-script/index.js';

const coreDir = process.env.EDU_OCR_CORE_DIR;
let core: unknown = null;

const refuseNetwork = async () => {
  throw new Error('OCR chạy ngoại tuyến: không được tải dữ liệu từ mạng.');
};

worker.setAdapter({
  getCore: async (_oem: number, _corePath: string, res: { progress: (p: unknown) => void }) => {
    if (!core) {
      if (!coreDir) throw new Error('Thiếu EDU_OCR_CORE_DIR');
      res.progress({ status: 'loading tesseract core', progress: 0 });
      // Electron (V8 hiện đại) luôn hỗ trợ WASM SIMD ⇒ dùng bản simd-lstm.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      core = require(join(coreDir, 'tesseract-core-simd-lstm.js'));
      res.progress({ status: 'loading tesseract core', progress: 1 });
    }
    return core;
  },
  gunzip: gunzipSync,
  fetch: refuseNetwork,
  readCache: promisify(readFile),
  writeCache: promisify(writeFile),
  deleteCache: (p: string) => promisify(unlink)(p).catch(() => undefined),
  checkCache: (p: string) =>
    promisify(access)(p)
      .then(() => true)
      .catch(() => false),
});

parentPort!.on('message', (packet: unknown) => {
  worker.dispatchHandlers(packet, (obj: unknown) => parentPort!.postMessage(obj));
});
