/** Phân số chính xác (BigInt) — dùng cho lời giải dạy học, không có sai số làm tròn. */

const babs = (a: bigint) => (a < 0n ? -a : a);
export function gcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export class Fraction {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new RangeError('Mẫu số bằng 0');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }

  /** "3", "-2.5", "1/3", "-7/4", "0,25" (dấu phẩy thập phân). */
  static parse(s: string): Fraction {
    const t = s.trim().replace(/\s+/g, '').replace(',', '.').replace('−', '-');
    let m = /^([+-]?\d+)\/([+-]?\d+)$/.exec(t);
    if (m) return new Fraction(BigInt(m[1]!), BigInt(m[2]!));
    m = /^([+-]?)(\d*)(?:\.(\d+))?$/.exec(t);
    if (!m || (!m[2] && !m[3])) throw new Error(`"${s}" không phải số hoặc phân số hợp lệ (vd 3, -2.5, 1/3)`);
    const frac = m[3] ?? '';
    const n = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
    return new Fraction(n, 10n ** BigInt(frac.length));
  }
  static of(x: number | bigint | Fraction): Fraction {
    if (x instanceof Fraction) return x;
    if (typeof x === 'bigint') return new Fraction(x);
    if (!Number.isFinite(x)) throw new RangeError('Không phải số hữu hạn');
    return Fraction.parse(String(x).includes('e') ? x.toFixed(12) : String(x));
  }

  add(o: Fraction) {
    return new Fraction(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  sub(o: Fraction) {
    return new Fraction(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  mul(o: Fraction) {
    return new Fraction(this.n * o.n, this.d * o.d);
  }
  div(o: Fraction) {
    if (o.n === 0n) throw new RangeError('Chia cho 0');
    return new Fraction(this.n * o.d, this.d * o.n);
  }
  neg() {
    return new Fraction(-this.n, this.d);
  }
  isZero() {
    return this.n === 0n;
  }
  isInteger() {
    return this.d === 1n;
  }
  sign() {
    return this.n === 0n ? 0 : this.n > 0n ? 1 : -1;
  }
  equals(o: Fraction) {
    return this.n === o.n && this.d === o.d;
  }
  toNumber() {
    return Number(this.n) / Number(this.d);
  }
  toString() {
    return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`;
  }
  toLatex() {
    if (this.d === 1n) return String(this.n);
    return `${this.n < 0n ? '-' : ''}\\frac{${babs(this.n)}}{${this.d}}`;
  }
}

/** Căn bậc hai nguyên (phần nguyên). */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('Số âm');
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/** n = k² · m với m không chứa thừa số chính phương (chỉ phân tích đầy đủ khi n < 10^12). */
export function simplifySqrt(n: bigint): { k: bigint; m: bigint } {
  if (n < 0n) throw new RangeError('Số âm');
  let k = 1n;
  let m = n;
  if (n > 10n ** 12n) {
    const r = isqrt(n);
    return r * r === n ? { k: r, m: 1n } : { k: 1n, m: n };
  }
  for (let p = 2n; p * p <= m; p++) {
    while (m % (p * p) === 0n) {
      m /= p * p;
      k *= p;
    }
  }
  return { k, m };
}
