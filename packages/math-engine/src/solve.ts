import { Fraction, simplifySqrt } from './fraction.js';

/** Lời giải dạy học: các bước (LaTeX) + kết luận. Tính toán bằng phân số chính xác. */
export interface Solution {
  steps: string[];
  /** Nghiệm dạng LaTeX. */
  roots: string[];
  /** Giá trị gần đúng (để kiểm tra/vẽ). */
  approx: number[];
  conclusion: string;
}

/** a·√m (a hữu tỉ, m không chính phương) dạng LaTeX. */
function radicalLatex(coef: Fraction, m: bigint): string {
  if (m === 1n) return coef.toLatex();
  const sign = coef.sign() < 0 ? '-' : '';
  const n = coef.n < 0n ? -coef.n : coef.n;
  const num = n === 1n ? `\\sqrt{${m}}` : `${n}\\sqrt{${m}}`;
  return coef.d === 1n ? `${sign}${num}` : `${sign}\\frac{${num}}{${coef.d}}`;
}

/** Hạng tử có dấu trong đa thức: "+ 3x", "- x", bỏ hạng tử 0. */
function term(c: Fraction, mono: string, first: boolean): string {
  if (c.isZero()) return '';
  const neg = c.sign() < 0;
  const abs = neg ? c.neg() : c;
  const coef = mono && abs.equals(new Fraction(1n)) ? '' : abs.toLatex();
  const body = `${coef}${mono}`;
  if (first) return neg ? `-${body}` : body;
  return neg ? ` - ${body}` : ` + ${body}`;
}
export function polyLatex(coefs: Fraction[], v = 'x'): string {
  const deg = coefs.length - 1;
  let s = '';
  coefs.forEach((c, i) => {
    const p = deg - i;
    const mono = p === 0 ? '' : p === 1 ? v : `${v}^{${p}}`;
    s += term(c, mono, s === '');
  });
  return s || '0';
}

const paren = (f: Fraction) => (f.sign() < 0 ? `\\left(${f.toLatex()}\\right)` : f.toLatex());

export function solveLinear(a: Fraction, b: Fraction): Solution {
  const eq = `${polyLatex([a, b])} = 0`;
  if (a.isZero()) {
    if (b.isZero()) return { steps: [eq, '0x = 0'], roots: [], approx: [], conclusion: 'Phương trình có vô số nghiệm.' };
    return { steps: [eq, `0x = ${b.neg().toLatex()}`], roots: [], approx: [], conclusion: 'Phương trình vô nghiệm.' };
  }
  const x = b.neg().div(a);
  return {
    steps: [eq, `${polyLatex([a, new Fraction(0n)])} = ${b.neg().toLatex()}`, `x = ${x.toLatex()}`],
    roots: [x.toLatex()],
    approx: [x.toNumber()],
    conclusion: `Phương trình có nghiệm duy nhất $x = ${x.toLatex()}$.`,
  };
}

/** ax² + bx + c = 0 với a, b, c hữu tỉ. */
export function solveQuadratic(a: Fraction, b: Fraction, c: Fraction): Solution {
  if (a.isZero()) {
    const s = solveLinear(b, c);
    return { ...s, steps: ['a = 0 \\Rightarrow \\text{phương trình bậc nhất}', ...s.steps] };
  }
  const four = new Fraction(4n);
  const two = new Fraction(2n);
  const delta = b.mul(b).sub(four.mul(a).mul(c));
  const steps = [`${polyLatex([a, b, c])} = 0`, `a = ${a.toLatex()},\\; b = ${b.toLatex()},\\; c = ${c.toLatex()}`];
  // Δ' khi b chẵn (cách trình bày quen thuộc ở chương trình phổ thông)
  const useHalf = b.isInteger() && b.n % 2n === 0n && a.isInteger() && c.isInteger();
  if (useHalf) {
    const bh = b.div(two);
    const dh = bh.mul(bh).sub(a.mul(c));
    steps.push(`b' = \\frac{b}{2} = ${bh.toLatex()}`, `\\Delta' = b'^2 - ac = ${paren(bh)}^2 - ${paren(a)}\\cdot${paren(c)} = ${dh.toLatex()}`);
  } else {
    steps.push(`\\Delta = b^2 - 4ac = ${paren(b)}^2 - 4\\cdot${paren(a)}\\cdot${paren(c)} = ${delta.toLatex()}`);
  }
  const D = useHalf ? "\\Delta'" : '\\Delta';
  const sgn = delta.sign();
  if (sgn < 0) return { steps: [...steps, `${D} < 0`], roots: [], approx: [], conclusion: 'Phương trình vô nghiệm (trong tập số thực).' };
  const x0 = b.neg().div(two.mul(a));
  if (sgn === 0) {
    return {
      steps: [...steps, `${D} = 0 \\Rightarrow x_1 = x_2 = -\\frac{b}{2a} = ${x0.toLatex()}`],
      roots: [x0.toLatex()],
      approx: [x0.toNumber()],
      conclusion: `Phương trình có nghiệm kép $x = ${x0.toLatex()}$.`,
    };
  }
  // √Δ = √(p/q) = √(p·q)/q = k√m / q
  const { k, m } = simplifySqrt(delta.n * delta.d);
  const half = new Fraction(k, delta.d).div(two.mul(a)); // hệ số của √m trong nghiệm
  const h = half.sign() < 0 ? half.neg() : half;
  const xs: [string, number][] = [1, -1].map((s) => {
    if (m === 1n) {
      const r = x0.add(s > 0 ? h : h.neg());
      return [r.toLatex(), r.toNumber()];
    }
    const rad = radicalLatex(s > 0 ? h : h.neg(), m);
    const latex = x0.isZero() ? rad : `${x0.toLatex()} ${rad.startsWith('-') ? '- ' + rad.slice(1) : '+ ' + rad}`;
    return [latex, x0.toNumber() + s * h.toNumber() * Math.sqrt(Number(m))];
  });
  xs.sort((p, q) => p[1] - q[1]);
  const formula = useHalf ? "x_{1,2} = \\frac{-b' \\pm \\sqrt{\\Delta'}}{a}" : 'x_{1,2} = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}';
  return {
    steps: [...steps, `${D} > 0 \\Rightarrow ${formula}`, `x_1 = ${xs[0]![0]},\\quad x_2 = ${xs[1]![0]}`],
    roots: xs.map((p) => p[0]),
    approx: xs.map((p) => p[1]),
    conclusion: `Phương trình có hai nghiệm phân biệt $x_1 = ${xs[0]![0]}$, $x_2 = ${xs[1]![0]}$.`,
  };
}

export interface LinearSystemResult {
  kind: 'unique' | 'none' | 'infinite';
  solution: Fraction[] | null;
  steps: string[];
  conclusion: string;
}

const VARS = ['x', 'y', 'z', 't'];

function systemLatex(A: Fraction[][], b: Fraction[]): string {
  const rows = A.map((row, i) => {
    let s = '';
    row.forEach((c, j) => (s += term(c, VARS[j]!, s === '')));
    return `${s || '0'} = ${b[i]!.toLatex()}`;
  });
  return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
}

/** Hệ n phương trình n ẩn (2 ≤ n ≤ 4), khử Gauss–Jordan bằng phân số. */
export function solveLinearSystem(A: Fraction[][], b: Fraction[]): LinearSystemResult {
  const n = A.length;
  if (n < 2 || n > 4 || b.length !== n || A.some((r) => r.length !== n)) throw new Error('Hỗ trợ hệ vuông 2–4 ẩn');
  const M = A.map((r, i) => [...r, b[i]!]);
  const steps = [systemLatex(A, b)];
  let row = 0;
  const pivots: number[] = [];
  for (let col = 0; col < n && row < n; col++) {
    const p = M.findIndex((r, i) => i >= row && !r[col]!.isZero());
    if (p < 0) continue;
    [M[row], M[p]] = [M[p]!, M[row]!];
    const pv = M[row]![col]!;
    M[row] = M[row]!.map((v) => v.div(pv));
    for (let i = 0; i < n; i++) {
      if (i === row || M[i]![col]!.isZero()) continue;
      const f = M[i]![col]!;
      M[i] = M[i]!.map((v, j) => v.sub(f.mul(M[row]![j]!)));
    }
    pivots.push(col);
    row++;
  }
  steps.push(systemLatex(M.map((r) => r.slice(0, n)), M.map((r) => r[n]!)));
  const inconsistent = M.some((r) => r.slice(0, n).every((v) => v.isZero()) && !r[n]!.isZero());
  if (inconsistent) return { kind: 'none', solution: null, steps, conclusion: 'Hệ phương trình vô nghiệm.' };
  if (pivots.length < n) return { kind: 'infinite', solution: null, steps, conclusion: 'Hệ phương trình có vô số nghiệm.' };
  const sol = M.map((r) => r[n]!);
  return {
    kind: 'unique',
    solution: sol,
    steps,
    conclusion: `Hệ có nghiệm duy nhất $(${VARS.slice(0, n).join('; ')}) = (${sol.map((s) => s.toLatex()).join('; ')})$.`,
  };
}
