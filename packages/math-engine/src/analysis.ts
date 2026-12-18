/** Phân tích số cho đồ thị: lấy mẫu, cắt đoạn tại điểm gián đoạn, nghiệm, cực trị, giao điểm. */

export type Fn = (x: number) => number;
export type Point = [number, number];

export function samplePoints(f: Fn, xmin: number, xmax: number, n = 600): Point[] {
  if (!(xmax > xmin)) throw new Error('Khoảng x không hợp lệ (cần xmin < xmax)');
  const pts: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const x = xmin + ((xmax - xmin) * i) / n;
    pts.push([x, f(x)]);
  }
  return pts;
}

/**
 * Tách thành các đoạn liền để vẽ: ngắt tại điểm không xác định và tại tiệm cận đứng
 * (giá trị ở trung điểm nằm ngoài khoảng giữa hai đầu ⇒ hàm không liên tục trên khoảng đó).
 */
export function segments(f: Fn, pts: Point[], yRange: number): Point[][] {
  const out: Point[][] = [];
  let cur: Point[] = [];
  const flush = () => {
    if (cur.length) out.push(cur);
    cur = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (!Number.isFinite(p[1])) {
      flush();
      continue;
    }
    const prev = cur[cur.length - 1];
    if (prev && Math.abs(p[1] - prev[1]) > yRange * 0.5) {
      const xm = (prev[0] + p[0]) / 2;
      const ym = f(xm);
      const lo = Math.min(prev[1], p[1]);
      const hi = Math.max(prev[1], p[1]);
      const tol = (hi - lo) * 0.01;
      // Hàm liên tục (vd đường dốc 100x) có giá trị trung điểm nằm giữa hai đầu; tiệm cận thì không.
      const between = Number.isFinite(ym) && ym >= lo - tol && ym <= hi + tol;
      if (!between) flush();
    }
    cur.push(p);
  }
  flush();
  return out;
}

/** Khoảng y tự động: bỏ 2% giá trị cực đoan (tránh tiệm cận làm dẹt đồ thị), thêm lề 10%. */
export function autoYRange(pts: Point[]): [number, number] {
  const ys = pts.map((p) => p[1]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!ys.length) return [-10, 10];
  const lo = ys[Math.floor(ys.length * 0.02)]!;
  const hi = ys[Math.min(ys.length - 1, Math.ceil(ys.length * 0.98) - 1)]!;
  if (hi - lo < 1e-9) return [lo - 1, hi + 1];
  const m = (hi - lo) * 0.1;
  return [lo - m, hi + m];
}

function bisect(f: Fn, a: number, b: number, fa: number): number {
  for (let k = 0; k < 200 && b - a > 1e-14 * Math.max(1, Math.abs(a)); k++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (!Number.isFinite(fm)) return NaN;
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return (a + b) / 2;
}

function goldenMin(g: Fn, a: number, b: number): number {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  let gc = g(c);
  let gd = g(d);
  for (let k = 0; k < 200 && Math.abs(b - a) > 1e-13 * Math.max(1, Math.abs(a)); k++) {
    if (gc < gd) {
      b = d;
      d = c;
      gd = gc;
      c = b - r * (b - a);
      gc = g(c);
    } else {
      a = c;
      c = d;
      gc = gd;
      d = a + r * (b - a);
      gd = g(d);
    }
  }
  return (a + b) / 2;
}

const scaleOf = (pts: Point[]) => Math.max(1, ...pts.map((p) => Math.abs(p[1])).filter(Number.isFinite));

/** Làm tròn hiển thị: bỏ sai số dấu phẩy động (1.9999999999 → 2). */
export function clean(x: number, digits = 10): number {
  const r = Number(x.toFixed(digits));
  return Object.is(r, -0) ? 0 : r;
}

function dedupe(xs: number[], tol: number): number[] {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of s) if (!out.length || Math.abs(x - out[out.length - 1]!) > tol) out.push(x);
  return out;
}

/** Nghiệm của f trên [a; b]: đổi dấu (loại tiệm cận) + nghiệm kép (|f| cực tiểu bằng 0). */
export function findRoots(f: Fn, a: number, b: number, n = 2000): number[] {
  const pts = samplePoints(f, a, b, n);
  const scale = scaleOf(pts);
  const step = (b - a) / n;
  const roots: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]!;
    if (y === 0) {
      roots.push(x);
      continue;
    }
    const prev = pts[i - 1];
    if (prev && Number.isFinite(prev[1]) && Number.isFinite(y) && prev[1] !== 0 && Math.sign(prev[1]) !== Math.sign(y)) {
      const r = bisect(f, prev[0], x, prev[1]);
      // Đổi dấu qua tiệm cận (vd tan x tại π/2): giá trị tại "nghiệm" không gần 0 ⇒ bỏ.
      if (Number.isFinite(r) && Math.abs(f(r)) < 1e-6 * scale) roots.push(r);
      continue;
    }
    const next = pts[i + 1];
    if (prev && next && Number.isFinite(prev[1]) && Number.isFinite(next[1]) && Number.isFinite(y)) {
      if (Math.abs(y) <= Math.abs(prev[1]) && Math.abs(y) <= Math.abs(next[1]) && Math.sign(prev[1]) === Math.sign(next[1])) {
        const r = goldenMin((t) => Math.abs(f(t)), prev[0], next[0]);
        if (Math.abs(f(r)) < 1e-9 * scale) roots.push(r);
      }
    }
  }
  return dedupe(roots, step * 0.5).map((r) => clean(r));
}

export interface Extremum {
  x: number;
  y: number;
  kind: 'max' | 'min';
}

/** Cực trị địa phương (bên trong khoảng, hàm liên tục quanh điểm). */
export function findExtrema(f: Fn, a: number, b: number, n = 2000): Extremum[] {
  const pts = samplePoints(f, a, b, n);
  const step = (b - a) / n;
  const out: Extremum[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [, y0] = pts[i - 1]!;
    const [, y1] = pts[i]!;
    const [, y2] = pts[i + 1]!;
    if (![y0, y1, y2].every(Number.isFinite)) continue;
    const isMin = y1 < y0 && y1 <= y2;
    const isMax = y1 > y0 && y1 >= y2;
    if (!isMin && !isMax) continue;
    const lo = pts[i - 1]![0];
    const hi = pts[i + 1]![0];
    const x = goldenMin(isMin ? f : (t) => -f(t), lo, hi);
    const y = f(x);
    // Loại "đỉnh nhọn" do tiệm cận: các điểm lân cận phải liên tục (chênh lệch nhỏ).
    if (!Number.isFinite(y) || Math.abs(y - y1) > Math.abs(y0 - y1) + Math.abs(y2 - y1) + 1e-9) continue;
    out.push({ x, y, kind: isMin ? 'min' : 'max' });
  }
  const xs = dedupe(out.map((e) => e.x), step);
  return xs.map((x) => {
    const e = out.find((o) => o.x === x)!;
    return { x: clean(x, 8), y: clean(e.y, 8), kind: e.kind };
  });
}

/** Giao điểm của hai đồ thị trên [a; b]. */
export function intersections(f: Fn, g: Fn, a: number, b: number): Point[] {
  return findRoots((x) => f(x) - g(x), a, b).map((x) => [x, clean(f(x))]);
}

/** Bảng giá trị (bước đều). */
export function valueTable(f: Fn, from: number, to: number, step: number): Point[] {
  if (!(step > 0)) throw new Error('Bước phải dương');
  const n = Math.floor((to - from) / step + 1e-9);
  if (n > 1000) throw new Error('Bảng quá dài (tối đa 1000 dòng)');
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = clean(from + i * step);
    return [x, f(x)] as Point;
  });
}
