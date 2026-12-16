import { useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import {
  ExprError, Fraction, autoYRange, compile, findExtrema, findRoots, intersections, parse, samplePoints, segments, solveLinearSystem,
  solveQuadratic, toLatex, valueTable, clean, type Point,
} from '@edu/math-engine';
import { edu, local } from '../lib/bridge';
import { Alert, PageHeader } from '../components/ui';

/** Công thức hiển thị bằng KaTeX; lỗi cú pháp trả về thông báo thay vì làm vỡ trang. */
function Tex({ latex, display = true }: { latex: string; display?: boolean }) {
  const r = useMemo(() => {
    try {
      return { html: katex.renderToString(latex, { displayMode: display, throwOnError: true, trust: false, strict: 'ignore' }) };
    } catch (e) {
      return { err: (e as Error).message.replace(/^KaTeX parse error: /, '') };
    }
  }, [latex, display]);
  if ('err' in r) return <div className="text-sm text-red-600">Lỗi công thức: {r.err}</div>;
  return <span dangerouslySetInnerHTML={{ __html: r.html! }} />;
}

/** MathML chuẩn W3C (do KaTeX sinh) — để dán sang phần mềm khác. */
export function latexToMathml(latex: string): string {
  const html = katex.renderToString(latex, { displayMode: true, output: 'mathml', throwOnError: true, trust: false, strict: 'ignore' });
  const m = /<math[\s\S]*<\/math>/.exec(html);
  if (!m) throw new Error('Không tạo được MathML');
  return m[0];
}

const copy = (s: string) => navigator.clipboard.writeText(s);

type Tab = 'formula' | 'graph' | 'solve';
export function MathToolsPage() {
  const [tab, setTab] = useState<Tab>('formula');
  return (
    <div>
      <PageHeader title="Công cụ Toán học" subtitle="Soạn công thức LaTeX, vẽ đồ thị hàm số, giải phương trình — tính chính xác bằng phân số, chạy ngoại tuyến." />
      <div role="tablist" className="mb-4 flex gap-2">
        {(
          [
            ['formula', 'Soạn công thức'],
            ['graph', 'Đồ thị hàm số'],
            ['solve', 'Giải phương trình'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'formula' && <FormulaTab />}
      {tab === 'graph' && <GraphTab />}
      {tab === 'solve' && <SolveTab />}
    </div>
  );
}

// ---------------- Soạn công thức ----------------
const PALETTE: [string, string][] = [
  ['\\frac{a}{b}', '\\frac{}{}'], ['\\sqrt{x}', '\\sqrt{}'], ['\\sqrt[n]{x}', '\\sqrt[]{}'], ['x^{n}', '^{}'], ['x_{i}', '_{}'],
  ['\\pm', '\\pm '], ['\\le', '\\le '], ['\\ge', '\\ge '], ['\\ne', '\\ne '], ['\\approx', '\\approx '], ['\\infty', '\\infty '],
  ['\\pi', '\\pi '], ['\\alpha', '\\alpha '], ['\\beta', '\\beta '], ['\\Delta', '\\Delta '], ['\\in', '\\in '], ['\\mathbb{R}', '\\mathbb{R}'],
  ['\\Rightarrow', '\\Rightarrow '], ['\\Leftrightarrow', '\\Leftrightarrow '], ['\\vec{u}', '\\vec{}'], ['\\overline{AB}', '\\overline{}'],
  ['\\widehat{ABC}', '\\widehat{}'], ['\\triangle', '\\triangle '], ['\\perp', '\\perp '], ['\\parallel', '\\parallel '], ['\\int_a^b', '\\int_{}^{} '],
  ['\\sum_{i=1}^{n}', '\\sum_{i=1}^{n} '], ['\\lim_{x\\to a}', '\\lim_{x \\to } '], ['\\log_a', '\\log_{}'], ['\\begin{cases}\\cdot\\end{cases}', '\\begin{cases}  \\\\  \\end{cases}'],
  ['\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', '\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}'],
];

function FormulaTab() {
  const [src, setSrc] = useState('x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  const [expr, setExpr] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const insert = (snippet: string) => {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const next = src.slice(0, a) + snippet + src.slice(b);
    setSrc(next);
    const caret = a + (snippet.indexOf('{}') >= 0 ? snippet.indexOf('{}') + 1 : snippet.length);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };
  const exprLatex = useMemo(() => {
    if (!expr.trim()) return null;
    try {
      return { latex: toLatex(parse(expr, { variables: ['x', 'y', 'z', 't', 'a', 'b', 'c', 'm', 'n'] })) };
    } catch (e) {
      return { err: (e as Error).message };
    }
  }, [expr]);
  const doCopy = async (kind: 'latex' | 'mathml') => {
    setMsg(null);
    try {
      await copy(kind === 'latex' ? `$${src}$` : latexToMathml(src));
      setMsg({ kind: 'success', text: kind === 'latex' ? 'Đã sao chép LaTeX.' : 'Đã sao chép MathML.' });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-3">
        <div className="flex flex-wrap gap-1" aria-label="Bảng ký hiệu">
          {PALETTE.map(([show, ins]) => (
            <button key={show} type="button" className="btn-ghost min-w-10 px-2 py-1 text-sm" onClick={() => insert(ins)} title={ins.trim()}>
              <Tex latex={show} display={false} />
            </button>
          ))}
        </div>
        <label className="label" htmlFor="latex-src">Mã LaTeX</label>
        <textarea id="latex-src" ref={ta} className="input min-h-32 font-mono text-sm" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} />
        <div>
          <label className="label" htmlFor="expr-src">Hoặc gõ biểu thức thông thường để chuyển sang LaTeX</label>
          <div className="flex gap-2">
            <input id="expr-src" className="input font-mono" placeholder="vd: (x^2 - 1)/(2x + 3) + sqrt(x)" value={expr} onChange={(e) => setExpr(e.target.value)} />
            <button className="btn-ghost" disabled={!exprLatex || 'err' in exprLatex} onClick={() => exprLatex && 'latex' in exprLatex && setSrc(exprLatex.latex!)}>
              Dùng
            </button>
          </div>
          {exprLatex && 'err' in exprLatex && <div className="mt-1 text-xs text-red-600">{exprLatex.err}</div>}
        </div>
      </div>
      <div className="card space-y-3">
        <div className="label">Xem trước</div>
        <div className="min-h-24 overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 text-slate-900 dark:border-navy-700" data-testid="formula-preview">
          <Tex latex={src} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => void doCopy('latex')}><Copy className="h-4 w-4" /> Sao chép LaTeX</button>
          <button className="btn-ghost" onClick={() => void doCopy('mathml')}><Copy className="h-4 w-4" /> Sao chép MathML</button>
        </div>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <p className="text-xs text-slate-500">
          LaTeX dùng được trong giáo án, ngân hàng câu hỏi của phần mềm (viết trong $...$). MathML là định dạng chuẩn W3C; khả năng dán thành phương trình
          chỉnh sửa được phụ thuộc phần mềm đích (chưa kiểm thử với Microsoft Word trong phiên bản này). Xuất Word với phương trình OMML chỉnh sửa được
          thuộc chức năng Xuất tài liệu (Giai đoạn 4).
        </p>
      </div>
    </div>
  );
}

// ---------------- Đồ thị ----------------
const COLORS = ['#1d4ed8', '#dc2626', '#059669', '#b45309'];
const W = 760;
const H = 500;
const PAD = 36;

function niceStep(range: number, target = 10) {
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const fmt = (x: number) => String(clean(x, 6)).replace('.', ',');

interface Curve { src: string; f: ((x: number) => number) | null; err: string | null; latex: string | null }

function GraphTab() {
  const [fns, setFns] = useState<string[]>(['x^3 - 3x', '']);
  const [xmin, setXmin] = useState('-5');
  const [xmax, setXmax] = useState('5');
  const [autoY, setAutoY] = useState(true);
  const [ymin, setYmin] = useState('-5');
  const [ymax, setYmax] = useState('5');
  const [tableStep, setTableStep] = useState('1');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const curves: Curve[] = useMemo(
    () =>
      fns.map((src) => {
        if (!src.trim()) return { src, f: null, err: null, latex: null };
        try {
          return { src, f: compile(src), err: null, latex: toLatex(parse(src)) };
        } catch (e) {
          return { src, f: null, err: e instanceof ExprError ? e.message : String(e), latex: null };
        }
      }),
    [fns],
  );
  const a = Number(xmin.replace(',', '.'));
  const b = Number(xmax.replace(',', '.'));
  const rangeErr = !(Number.isFinite(a) && Number.isFinite(b) && b > a) ? 'Khoảng x không hợp lệ (cần x min < x max).' : b - a > 1e6 ? 'Khoảng x quá rộng.' : null;

  const plot = useMemo(() => {
    if (rangeErr) return null;
    const samples = curves.map((c) => (c.f ? samplePoints(c.f, a, b, 800) : null));
    let y0: number;
    let y1: number;
    if (autoY) {
      const all = samples.flatMap((s) => s ?? []);
      [y0, y1] = all.length ? autoYRange(all) : [-5, 5];
    } else {
      y0 = Number(ymin.replace(',', '.'));
      y1 = Number(ymax.replace(',', '.'));
      if (!(y1 > y0)) return { err: 'Khoảng y không hợp lệ.' };
    }
    const sx = (x: number) => PAD + ((x - a) / (b - a)) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD);
    const paths = curves.map((c, i) => {
      const s = samples[i];
      if (!c.f || !s) return null;
      return segments(c.f, s, y1 - y0)
        .map((seg) => {
          const pts = seg.map(([x, y]) => [sx(x), Math.max(-H, Math.min(2 * H, sy(y)))] as const);
          return 'M' + pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L');
        })
        .join(' ');
    });
    const analysis = curves.map((c) => (c.f ? { roots: findRoots(c.f, a, b), extrema: findExtrema(c.f, a, b) } : null));
    const cross: Point[] = curves[0]?.f && curves[1]?.f ? intersections(curves[0].f, curves[1].f, a, b) : [];
    return { y0, y1, sx, sy, paths, analysis, cross, xs: niceStep(b - a), ys: niceStep(y1 - y0) };
  }, [curves, a, b, autoY, ymin, ymax, rangeErr]);

  const table = useMemo(() => {
    const f = curves[0]?.f;
    const st = Number(tableStep.replace(',', '.'));
    if (!f || rangeErr || !(st > 0)) return null;
    try {
      return valueTable(f, a, b, st);
    } catch (e) {
      return { err: (e as Error).message };
    }
  }, [curves, a, b, tableStep, rangeErr]);

  const svgText = () => {
    const el = svgRef.current!;
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  };
  const exportSvg = async () => {
    setMsg(null);
    try {
      const p = await local(edu().saveExport('svg', 'do-thi', svgText()));
      if (p) setMsg({ kind: 'success', text: `Đã lưu ${p}` });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };
  const exportPng = async () => {
    setMsg(null);
    try {
      const url = URL.createObjectURL(new Blob([svgText()], { type: 'image/svg+xml' }));
      const img = new Image();
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('Không dựng được ảnh'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = W * 2;
      canvas.height = H * 2;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const p = await local(edu().saveExport('png', 'do-thi', canvas.toDataURL('image/png')));
      if (p) setMsg({ kind: 'success', text: `Đã lưu ${p}` });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="card overflow-x-auto">
        {rangeErr || (plot && 'err' in plot) ? (
          <Alert kind="error">{rangeErr ?? (plot as { err: string }).err}</Alert>
        ) : plot && !('err' in plot) ? (
          <svg ref={svgRef} width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="max-w-full bg-white" role="img" aria-label="Đồ thị hàm số" fontFamily="Arial, sans-serif">
            <rect x={0} y={0} width={W} height={H} fill="#ffffff" />
            {/* lưới */}
            {Array.from({ length: Math.floor((b - a) / plot.xs) + 2 }, (_, i) => Math.ceil(a / plot.xs) * plot.xs + i * plot.xs)
              .filter((x) => x <= b + 1e-9)
              .map((x) => (
                <g key={`gx${x}`}>
                  <line x1={plot.sx(x)} x2={plot.sx(x)} y1={PAD} y2={H - PAD} stroke="#e2e8f0" />
                  {Math.abs(x) > 1e-12 && (
                    <text x={plot.sx(x)} y={Math.min(H - PAD + 14, Math.max(PAD + 12, plot.sy(0) + 14))} fontSize={11} textAnchor="middle" fill="#475569">
                      {fmt(x)}
                    </text>
                  )}
                </g>
              ))}
            {Array.from({ length: Math.floor((plot.y1 - plot.y0) / plot.ys) + 2 }, (_, i) => Math.ceil(plot.y0 / plot.ys) * plot.ys + i * plot.ys)
              .filter((y) => y <= plot.y1 + 1e-9)
              .map((y) => (
                <g key={`gy${y}`}>
                  <line x1={PAD} x2={W - PAD} y1={plot.sy(y)} y2={plot.sy(y)} stroke="#e2e8f0" />
                  {Math.abs(y) > 1e-12 && (
                    <text x={Math.min(W - PAD - 4, Math.max(PAD + 4, plot.sx(0) - 4))} y={plot.sy(y) + 4} fontSize={11} textAnchor="end" fill="#475569">
                      {fmt(y)}
                    </text>
                  )}
                </g>
              ))}
            {/* trục */}
            {plot.y0 <= 0 && plot.y1 >= 0 && <line x1={PAD} x2={W - PAD} y1={plot.sy(0)} y2={plot.sy(0)} stroke="#0f172a" strokeWidth={1.4} />}
            {a <= 0 && b >= 0 && <line x1={plot.sx(0)} x2={plot.sx(0)} y1={PAD} y2={H - PAD} stroke="#0f172a" strokeWidth={1.4} />}
            {a <= 0 && b >= 0 && plot.y0 <= 0 && plot.y1 >= 0 && (
              <>
                <text x={plot.sx(0) - 5} y={plot.sy(0) + 14} fontSize={11} textAnchor="end" fill="#0f172a">O</text>
                <text x={W - PAD + 4} y={plot.sy(0) + 4} fontSize={13} fontStyle="italic" fill="#0f172a">x</text>
                <text x={plot.sx(0) + 4} y={PAD - 6} fontSize={13} fontStyle="italic" fill="#0f172a">y</text>
              </>
            )}
            <clipPath id="plot-area">
              <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} />
            </clipPath>
            <g clipPath="url(#plot-area)">
              {plot.paths.map((d, i) => d && <path key={i} d={d} fill="none" stroke={COLORS[i]} strokeWidth={2.2} data-testid={`curve-${i}`} />)}
              {plot.cross.map(([x, y], i) => (
                <circle key={i} cx={plot.sx(x)} cy={plot.sy(y)} r={4} fill="#0f172a" />
              ))}
            </g>
            {curves.map(
              (c, i) =>
                c.f && (
                  <text key={i} x={PAD + 8} y={PAD + 16 + i * 18} fontSize={13} fill={COLORS[i]}>
                    {`y = ${c.src}`}
                  </text>
                ),
            )}
          </svg>
        ) : null}
        {msg && <div className="mt-3"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      </div>

      <div className="space-y-4">
        <div className="card space-y-3">
          {fns.map((s, i) => (
            <div key={i}>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: COLORS[i] }} />
                <span className="shrink-0 text-sm whitespace-nowrap">y =</span>
                <input className="input font-mono" value={s} placeholder="vd: sin(x), 2x^2-1, 1/(x-1)" onChange={(e) => setFns(fns.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`Hàm số ${i + 1}`} />
                {fns.length > 1 && (
                  <button className="btn-ghost px-2 py-1" onClick={() => setFns(fns.filter((_, k) => k !== i))} aria-label={`Bỏ hàm ${i + 1}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {curves[i]?.err && <div className="mt-1 text-xs text-red-600">{curves[i]!.err}</div>}
              {curves[i]?.latex && <div className="mt-1 text-sm"><Tex latex={`y = ${curves[i]!.latex}`} display={false} /></div>}
            </div>
          ))}
          {fns.length < 4 && (
            <button className="btn-ghost w-full" onClick={() => setFns([...fns, ''])}><Plus className="h-4 w-4" /> Thêm hàm số</button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="xmin">x min</label><input id="xmin" className="input" value={xmin} onChange={(e) => setXmin(e.target.value)} /></div>
            <div><label className="label" htmlFor="xmax">x max</label><input id="xmax" className="input" value={xmax} onChange={(e) => setXmax(e.target.value)} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoY} onChange={(e) => setAutoY(e.target.checked)} /> Tự động chọn khoảng y</label>
          {!autoY && (
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="ymin">y min</label><input id="ymin" className="input" value={ymin} onChange={(e) => setYmin(e.target.value)} /></div>
              <div><label className="label" htmlFor="ymax">y max</label><input id="ymax" className="input" value={ymax} onChange={(e) => setYmax(e.target.value)} /></div>
            </div>
          )}
          <div className="flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => void exportSvg()} disabled={!plot || 'err' in plot}><Download className="h-4 w-4" /> SVG</button>
            <button className="btn-ghost flex-1" onClick={() => void exportPng()} disabled={!plot || 'err' in plot}><Download className="h-4 w-4" /> PNG</button>
          </div>
          <p className="text-xs text-slate-500">Hàm hỗ trợ: sin cos tan cot arcsin arccos arctan sqrt cbrt abs ln log log(a, x) exp; hằng số pi, e; dùng dấu chấm cho số thập phân. Lượng giác tính theo radian.</p>
        </div>

        {plot && !('err' in plot) && (
          <div className="card space-y-2 text-sm" data-testid="graph-analysis">
            <div className="font-semibold">Phân tích trên [{fmt(a)}; {fmt(b)}] (tính số gần đúng)</div>
            {curves.map((c, i) => {
              const an = plot.analysis[i];
              if (!c.f || !an) return null;
              return (
                <div key={i} style={{ color: COLORS[i] }}>
                  <div>Nghiệm (y = 0): {an.roots.length ? an.roots.map((r) => `x ≈ ${fmt(r)}`).join('; ') : 'không có trong khoảng'}</div>
                  <div>
                    Cực trị: {an.extrema.length ? an.extrema.map((e) => `${e.kind === 'max' ? 'CĐ' : 'CT'} (${fmt(e.x)}; ${fmt(e.y)})`).join('; ') : 'không có trong khoảng'}
                  </div>
                </div>
              );
            })}
            {curves[0]?.f && curves[1]?.f && (
              <div>Giao điểm (1) và (2): {plot.cross.length ? plot.cross.map(([x, y]) => `(${fmt(x)}; ${fmt(y)})`).join('; ') : 'không có trong khoảng'}</div>
            )}
          </div>
        )}

        {table && (
          <div className="card text-sm">
            <div className="mb-2 flex items-center gap-2">
              <span className="font-semibold">Bảng giá trị hàm (1), bước</span>
              <input className="input w-20" value={tableStep} onChange={(e) => setTableStep(e.target.value)} aria-label="Bước bảng giá trị" />
            </div>
            {'err' in table ? (
              <Alert kind="error">{table.err}</Alert>
            ) : (
              <div className="max-h-60 overflow-auto">
                <table className="table">
                  <thead><tr><th>x</th><th>y</th></tr></thead>
                  <tbody>
                    {table.map(([x, y]) => (
                      <tr key={x}><td>{fmt(x)}</td><td>{Number.isFinite(y) ? fmt(y) : 'không xác định'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Giải phương trình ----------------
function SolveTab() {
  const [kind, setKind] = useState<'quadratic' | 'system'>('quadratic');
  const [abc, setAbc] = useState(['1', '-5', '6']);
  const [n, setN] = useState(2);
  const [A, setA] = useState<string[][]>([['2', '1', '0'], ['1', '-1', '0'], ['0', '0', '1']]);
  const [B, setB] = useState<string[]>(['5', '1', '0']);
  const result = useMemo(() => {
    try {
      if (kind === 'quadratic') {
        const [a, b, c] = abc.map((s, i) => {
          try {
            return Fraction.parse(s || '0');
          } catch {
            throw new Error(`Hệ số ${'abc'[i]} không hợp lệ: "${s}" (nhập số nguyên, thập phân hoặc phân số như 1/3)`);
          }
        }) as [Fraction, Fraction, Fraction];
        const s = solveQuadratic(a, b, c);
        return { steps: s.steps, conclusion: s.conclusion, approx: s.approx.map((x) => `≈ ${fmt(x)}`).join(';  ') };
      }
      const M = A.slice(0, n).map((r, i) => r.slice(0, n).map((s, j) => {
        try {
          return Fraction.parse(s || '0');
        } catch {
          throw new Error(`Hệ số dòng ${i + 1}, cột ${j + 1} không hợp lệ: "${s}"`);
        }
      }));
      const rhs = B.slice(0, n).map((s, i) => {
        try {
          return Fraction.parse(s || '0');
        } catch {
          throw new Error(`Vế phải dòng ${i + 1} không hợp lệ: "${s}"`);
        }
      });
      const r = solveLinearSystem(M, rhs);
      return { steps: r.steps, conclusion: r.conclusion, approx: r.solution ? r.solution.map((x) => `≈ ${fmt(x.toNumber())}`).join(';  ') : '' };
    } catch (e) {
      return { err: (e as Error).message };
    }
  }, [kind, abc, n, A, B]);
  const vars = ['x', 'y', 'z'];
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <div className="card space-y-3">
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as 'quadratic' | 'system')} aria-label="Loại phương trình">
          <option value="quadratic">Phương trình bậc hai ax² + bx + c = 0</option>
          <option value="system">Hệ phương trình bậc nhất</option>
        </select>
        {kind === 'quadratic' ? (
          <div className="grid grid-cols-3 gap-2">
            {['a', 'b', 'c'].map((l, i) => (
              <div key={l}>
                <label className="label" htmlFor={`q${l}`}>{l}</label>
                <input id={`q${l}`} className="input font-mono" value={abc[i]} onChange={(e) => setAbc(abc.map((x, k) => (k === i ? e.target.value : x)))} />
              </div>
            ))}
          </div>
        ) : (
          <>
            <select className="input" value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="Số ẩn">
              <option value={2}>2 ẩn (x, y)</option>
              <option value={3}>3 ẩn (x, y, z)</option>
            </select>
            {Array.from({ length: n }, (_, i) => (
              <div key={i} className="flex items-center gap-1 text-sm">
                {Array.from({ length: n }, (_, j) => (
                  <span key={j} className="flex items-center gap-1">
                    <input className="input w-16 px-2 font-mono" value={A[i]![j]} aria-label={`Hệ số ${vars[j]} dòng ${i + 1}`} onChange={(e) => setA(A.map((r, ii) => (ii === i ? r.map((v, jj) => (jj === j ? e.target.value : v)) : r)))} />
                    <i>{vars[j]}</i>
                    {j < n - 1 ? ' +' : ' ='}
                  </span>
                ))}
                <input className="input w-16 px-2 font-mono" value={B[i]} aria-label={`Vế phải dòng ${i + 1}`} onChange={(e) => setB(B.map((v, ii) => (ii === i ? e.target.value : v)))} />
              </div>
            ))}
          </>
        )}
        <p className="text-xs text-slate-500">Nhập số nguyên, số thập phân (2.5 hoặc 2,5) hoặc phân số (−1/3). Kết quả tính chính xác bằng phân số, căn được rút gọn.</p>
      </div>
      <div className="card space-y-2" data-testid="solve-result">
        {'err' in result ? (
          <Alert kind="error">{result.err}</Alert>
        ) : (
          <>
            {result.steps.map((s, i) => (
              <div key={i} className="overflow-x-auto"><Tex latex={s} /></div>
            ))}
            <div className="border-t border-slate-200 pt-2 font-semibold dark:border-navy-700"><MathConclusion text={result.conclusion} /></div>
            {result.approx && <div className="text-sm text-slate-500">Giá trị gần đúng: {result.approx}</div>}
            <button className="btn-ghost" onClick={() => void copy([...result.steps.map((s) => `$$${s}$$`), result.conclusion].join('\n'))}>
              <Copy className="h-4 w-4" /> Sao chép lời giải (LaTeX)
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function MathConclusion({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return <span>{parts.map((p, i) => (p.startsWith('$') ? <Tex key={i} latex={p.slice(1, -1)} display={false} /> : <span key={i}>{p}</span>))}</span>;
}
