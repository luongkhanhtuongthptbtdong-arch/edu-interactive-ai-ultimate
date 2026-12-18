// Sinh export-dist/katex-inline.css: CSS KaTeX với phông WOFF2 nhúng sẵn (data URI) để HTML/PDF xuất ra
// hiển thị công thức đúng mà không cần mạng. Cùng thuật toán với inlineKatexCss() trong @edu/document-export.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'export-dist');
const require = createRequire(join(here, '..', 'package.json'));
const dist = join(dirname(require.resolve('katex/package.json')), 'dist');
const css = readFileSync(join(dist, 'katex.min.css'), 'utf8').replace(/src:([^;}]+)/g, (all, list) => {
  const m = /url\((?:"|')?fonts\/([^)"']+\.woff2)(?:"|')?\)\s*format\(["']woff2["']\)/.exec(list);
  if (!m) return all;
  return `src:url(data:font/woff2;base64,${readFileSync(join(dist, 'fonts', m[1])).toString('base64')}) format("woff2")`;
});
if (/url\(fonts\//.test(css)) throw new Error('Còn phông KaTeX chưa nhúng');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'katex-inline.css'), css);
writeFileSync(join(out, 'LICENSE-katex.txt'), readFileSync(join(dirname(dist), 'LICENSE')));
// Đóng gói SCORM: trình phát + lược đồ XSD chuẩn (packages/scorm).
const scorm = join(here, '..', '..', '..', 'packages', 'scorm');
for (const d of ['assets', 'schemas']) cpSync(join(scorm, d), join(out, 'scorm', d), { recursive: true });
console.log('Export resources ->', out);
