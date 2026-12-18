import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * CSS KaTeX tự chứa: phông WOFF2 nhúng thành data URI (bỏ WOFF/TTF dự phòng) để tệp HTML/PDF hiển thị công thức
 * đúng mà không cần mạng hay tệp phông kèm theo. Chỉ dùng trong Node (tiến trình chính Electron / script build).
 */
export function inlineKatexCss(css: string, readFont: (file: string) => Uint8Array): string {
  return css.replace(/src:([^;}]+)/g, (_all, list: string) => {
    const m = /url\((?:"|')?fonts\/([^)"']+\.woff2)(?:"|')?\)\s*format\(["']woff2["']\)/.exec(list);
    if (!m) return `src:${list}`;
    const b64 = Buffer.from(readFont(m[1]!)).toString('base64');
    return `src:url(data:font/woff2;base64,${b64}) format("woff2")`;
  });
}

/** Đọc katex.min.css từ gói katex đã cài và nhúng phông. */
export function buildKatexInlineCss(): string {
  const require = createRequire(import.meta.url);
  const dist = join(dirname(require.resolve('katex/package.json')), 'dist');
  return inlineKatexCss(readFileSync(join(dist, 'katex.min.css'), 'utf8'), (f) => readFileSync(join(dist, 'fonts', f)));
}
