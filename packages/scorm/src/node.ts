import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_FILES } from './manifest.js';
import type { ScormAssets } from './build.js';

/** Thư mục gốc của package (chứa assets/ và schemas/) khi chạy từ mã nguồn (tính khi gọi: bản gộp CJS không có import.meta.url). */
export const scormPackageDir = () => join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Đọc tài nguyên đóng gói từ đĩa: `dir` chứa assets/player.js, assets/player.css, schemas/scorm12, schemas/scorm2004.
 * Ứng dụng Desktop chép các thư mục này vào export-dist/scorm khi build.
 */
export function loadScormAssets(katexCss: string, dir: string = scormPackageDir()): ScormAssets {
  const need = (p: string) => {
    const f = join(dir, p);
    if (!existsSync(f)) throw new Error(`Thiếu tài nguyên đóng gói SCORM: ${p}. Hãy chạy lại bước build của ứng dụng.`);
    return f;
  };
  const read = (sub: string, files: string[]) => Object.fromEntries(files.map((f) => [f, readFileSync(need(join('schemas', sub, f)))]));
  return {
    katexCss,
    playerJs: readFileSync(need('assets/player.js'), 'utf8'),
    playerCss: readFileSync(need('assets/player.css'), 'utf8'),
    schemas: { '1.2': read('scorm12', SCHEMA_FILES['1.2']), '2004': read('scorm2004', SCHEMA_FILES['2004']) },
  };
}
