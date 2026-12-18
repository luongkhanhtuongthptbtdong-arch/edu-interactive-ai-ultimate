/**
 * LaTeX → SVG độc lập (glyph là đường path, không cần phông) bằng MathJax 3, chạy hoàn toàn trong task pane.
 * Nạp lười (dynamic import) để task pane mở nhanh.
 */
type Convert = (latex: string, display: boolean) => string;
let converter: Promise<Convert> | null = null;

async function load(): Promise<Convert> {
  const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }, { AllPackages }] = await Promise.all([
    import('mathjax-full/js/mathjax.js'),
    import('mathjax-full/js/input/tex.js'),
    import('mathjax-full/js/output/svg.js'),
    import('mathjax-full/js/adaptors/liteAdaptor.js'),
    import('mathjax-full/js/handlers/html.js'),
    import('mathjax-full/js/input/tex/AllPackages.js'),
  ]);
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const doc = mathjax.document('', {
    // Không nạp gói mở rộng qua mạng; chỉ các gói đã đóng gói sẵn.
    InputJax: new TeX({ packages: AllPackages.filter((p: string) => p !== 'require' && p !== 'autoload'), formatError: (_jax: unknown, err: Error) => { throw err; } }),
    OutputJax: new SVG({ fontCache: 'none' }),
  });
  return (latex, display) => {
    const node = doc.convert(latex, { display, em: 16, ex: 8, containerWidth: 1280 });
    const svg = adaptor.firstChild(node) as Parameters<typeof adaptor.outerHTML>[0];
    return adaptor.outerHTML(svg);
  };
}

export interface MathSvg { svg: string; widthPx: number; heightPx: number }

/** Chuyển LaTeX sang SVG; ném lỗi (thông điệp tiếng Việt) nếu cú pháp sai. `color` dạng #RRGGBB. */
export async function latexToSvg(latex: string, opts: { display?: boolean; color?: string; heightPx?: number } = {}): Promise<MathSvg> {
  converter ??= load();
  const convert = await converter;
  let svg: string;
  try {
    svg = convert(latex.trim(), opts.display ?? true);
  } catch (e) {
    throw new Error(`Công thức LaTeX không hợp lệ: ${(e as Error).message}`, { cause: e });
  }
  if (svg.includes('data-mjx-error') || svg.includes('merror')) {
    const m = /data-mjx-error="([^"]*)"/.exec(svg);
    throw new Error(`Công thức LaTeX không hợp lệ${m ? `: ${m[1]}` : ''}`);
  }
  // MathJax đo theo ex; quy đổi 1ex = 8px, phóng theo chiều cao mong muốn.
  const w = Number(/width="([\d.]+)ex"/.exec(svg)?.[1] ?? '10');
  const h = Number(/height="([\d.]+)ex"/.exec(svg)?.[1] ?? '2');
  const scale = (opts.heightPx ?? h * 8 * 2) / (h * 8);
  const widthPx = Math.max(1, Math.round(w * 8 * scale));
  const heightPx = Math.max(1, Math.round(h * 8 * scale));
  svg = svg
    .replace(/width="[\d.]+ex"/, `width="${widthPx}"`)
    .replace(/height="[\d.]+ex"/, `height="${heightPx}"`)
    .replace(/style="[^"]*"/, '')
    .replace(/currentColor/g, opts.color ?? '#0B1F3A');
  if (!svg.includes('xmlns="http://www.w3.org/2000/svg"')) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return { svg, widthPx, heightPx };
}
