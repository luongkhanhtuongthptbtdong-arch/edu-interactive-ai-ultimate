/**
 * Bộ phân tích biểu thức toán học dạng chữ (không dùng eval):
 *   2x^2 - 3x + 1, sin(2x)/x, sqrt(x+1), |x-2|, log(2, x), 3π/4, x²
 * Hỗ trợ nhân ngầm (2x, 3(x+1), (x+1)(x-1)), lũy thừa kết hợp phải, -x^2 = -(x^2).
 */

export type Node =
  | { type: 'num'; value: number; raw: string }
  | { type: 'var'; name: string }
  | { type: 'const'; name: 'pi' | 'e' }
  | { type: 'neg'; arg: Node }
  | { type: 'bin'; op: '+' | '-' | '*' | '/' | '^'; left: Node; right: Node }
  | { type: 'call'; fn: FnName; args: Node[] };

export const FUNCTIONS = {
  sin: 1, cos: 1, tan: 1, cot: 1, arcsin: 1, arccos: 1, arctan: 1,
  sqrt: 1, cbrt: 1, abs: 1, ln: 1, log: [1, 2], exp: 1, floor: 1, ceil: 1,
} as const;
export type FnName = keyof typeof FUNCTIONS;
const ALIASES: Record<string, FnName> = { asin: 'arcsin', acos: 'arccos', atan: 'arctan', tg: 'tan', cotg: 'cot', lg: 'log' };
const CONSTANTS = { pi: 'pi', e: 'e' } as const;

export class ExprError extends Error {
  constructor(
    message: string,
    public position: number,
  ) {
    super(message);
  }
}

type Tok =
  | { t: 'num'; v: string; p: number }
  | { t: 'id'; v: string; p: number }
  | { t: 'op'; v: string; p: number }
  | { t: 'end'; p: number };

function normalize(src: string): string {
  return src
    .replace(/[−–]/g, '-')
    .replace(/[×·∙]/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\*\*/g, '^');
}

function tokenize(src: string, variables: readonly string[]): Tok[] {
  const s = normalize(src);
  const names = [...Object.keys(FUNCTIONS), ...Object.keys(ALIASES), ...Object.keys(CONSTANTS), ...variables].sort((a, b) => b.length - a.length);
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
      if (!m) throw new ExprError(`Số không hợp lệ tại vị trí ${i + 1}`, i);
      out.push({ t: 'num', v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const word = /^[A-Za-z_]+/.exec(s.slice(i))![0];
      // Tách chuỗi chữ thành các tên đã biết (vd "2pix" → pi, x), ưu tiên tên dài nhất.
      let k = 0;
      while (k < word.length) {
        const rest = word.slice(k);
        const name = names.find((n) => rest.startsWith(n));
        if (!name) throw new ExprError(`Không nhận ra "${rest}" (biến cho phép: ${variables.join(', ') || 'không có'})`, i + k);
        out.push({ t: 'id', v: name, p: i + k });
        k += name.length;
      }
      i += word.length;
      continue;
    }
    if ('+-*/^(),|'.includes(c)) {
      out.push({ t: 'op', v: c, p: i });
      i++;
      continue;
    }
    throw new ExprError(`Ký tự không hợp lệ "${c}" tại vị trí ${i + 1}`, i);
  }
  out.push({ t: 'end', p: s.length });
  return out;
}

export interface ParseOptions {
  /** Tên biến cho phép (mặc định ["x"]). */
  variables?: readonly string[];
}

export function parse(src: string, opts: ParseOptions = {}): Node {
  const variables = opts.variables ?? ['x'];
  if (!src.trim()) throw new ExprError('Biểu thức trống', 0);
  const toks = tokenize(src, variables);
  let pos = 0;
  let absDepth = 0;
  const peek = () => toks[pos]!;
  const isOp = (v: string) => peek().t === 'op' && (peek() as { v: string }).v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`Thiếu "${v}" tại vị trí ${peek().p + 1}`, peek().p);
    pos++;
  };

  function expr(): Node {
    let left = term();
    while (isOp('+') || isOp('-')) {
      const op = (toks[pos++] as { v: '+' | '-' }).v;
      left = { type: 'bin', op, left, right: term() };
    }
    return left;
  }
  function startsPrimary(): boolean {
    const t = peek();
    if (t.t === 'num' || t.t === 'id') return true;
    if (t.t === 'op' && t.v === '(') return true;
    return t.t === 'op' && t.v === '|' && absDepth === 0;
  }
  function term(): Node {
    let left = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (toks[pos++] as { v: '*' | '/' }).v;
        left = { type: 'bin', op, left, right: unary() };
      } else if (startsPrimary()) {
        left = { type: 'bin', op: '*', left, right: power() }; // nhân ngầm
      } else return left;
    }
  }
  function unary(): Node {
    if (isOp('-')) {
      pos++;
      return { type: 'neg', arg: unary() };
    }
    if (isOp('+')) {
      pos++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (isOp('^')) {
      pos++;
      return { type: 'bin', op: '^', left: base, right: unary() };
    }
    return base;
  }
  function primary(): Node {
    const t = peek();
    if (t.t === 'num') {
      pos++;
      return { type: 'num', value: Number(t.v), raw: t.v };
    }
    if (t.t === 'id') {
      pos++;
      const name = (ALIASES[t.v] ?? t.v) as string;
      if (name in CONSTANTS) return { type: 'const', name: name as 'pi' | 'e' };
      if (name in FUNCTIONS) {
        const fn = name as FnName;
        if (!isOp('(')) throw new ExprError(`Hàm ${fn} cần dấu ngoặc, ví dụ ${fn}(x)`, t.p);
        pos++;
        const args = [expr()];
        while (isOp(',')) {
          pos++;
          args.push(expr());
        }
        expect(')');
        const arity = FUNCTIONS[fn];
        const ok = typeof arity === 'number' ? args.length === arity : (arity as readonly number[]).includes(args.length);
        if (!ok) throw new ExprError(`Hàm ${fn} nhận ${Array.isArray(arity) ? arity.join(' hoặc ') : arity} đối số`, t.p);
        return { type: 'call', fn, args };
      }
      return { type: 'var', name };
    }
    if (t.t === 'op' && t.v === '(') {
      pos++;
      const e = expr();
      expect(')');
      return e;
    }
    if (t.t === 'op' && t.v === '|') {
      pos++;
      absDepth++;
      const e = expr();
      absDepth--;
      expect('|');
      return { type: 'call', fn: 'abs', args: [e] };
    }
    if (t.t === 'end') throw new ExprError('Biểu thức kết thúc đột ngột', t.p);
    throw new ExprError(`Không mong đợi "${t.v}" tại vị trí ${t.p + 1}`, t.p);
  }

  const node = expr();
  if (peek().t !== 'end') {
    const t = peek() as { v: string; p: number };
    throw new ExprError(`Không mong đợi "${t.v}" tại vị trí ${t.p + 1}`, t.p);
  }
  return node;
}

/** Giá trị số; NaN nếu ngoài tập xác định. Lượng giác dùng radian. */
export function evaluate(n: Node, vars: Record<string, number> = {}): number {
  switch (n.type) {
    case 'num':
      return n.value;
    case 'const':
      return n.name === 'pi' ? Math.PI : Math.E;
    case 'var': {
      const v = vars[n.name];
      if (v === undefined) throw new ExprError(`Chưa có giá trị cho biến ${n.name}`, 0);
      return v;
    }
    case 'neg':
      return -evaluate(n.arg, vars);
    case 'bin': {
      const a = evaluate(n.left, vars);
      const b = evaluate(n.right, vars);
      switch (n.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return b === 0 ? NaN : a / b;
        case '^':
          return pow(a, b, n.right);
      }
    }
    // eslint-disable-next-line no-fallthrough
    case 'call': {
      const a = n.args.map((x) => evaluate(x, vars));
      const x = a[0]!;
      switch (n.fn) {
        case 'sin': return Math.sin(x);
        case 'cos': return Math.cos(x);
        case 'tan': return Math.abs(Math.cos(x)) < 1e-15 ? NaN : Math.tan(x);
        case 'cot': return Math.abs(Math.sin(x)) < 1e-15 ? NaN : Math.cos(x) / Math.sin(x);
        case 'arcsin': return Math.asin(x);
        case 'arccos': return Math.acos(x);
        case 'arctan': return Math.atan(x);
        case 'sqrt': return x < 0 ? NaN : Math.sqrt(x);
        case 'cbrt': return Math.cbrt(x);
        case 'abs': return Math.abs(x);
        case 'ln': return x <= 0 ? NaN : Math.log(x);
        case 'log': {
          if (a.length === 1) return x <= 0 ? NaN : Math.log10(x);
          const [base, arg] = a as [number, number];
          return base <= 0 || base === 1 || arg <= 0 ? NaN : Math.log(arg) / Math.log(base);
        }
        case 'exp': return Math.exp(x);
        case 'floor': return Math.floor(x);
        case 'ceil': return Math.ceil(x);
      }
    }
  }
}

/** Lũy thừa số thực: cho phép căn bậc lẻ của số âm khi số mũ là phân số p/q với q lẻ viết dạng (1/3). */
function pow(a: number, b: number, expNode: Node): number {
  if (a < 0 && !Number.isInteger(b)) {
    if (expNode.type === 'bin' && expNode.op === '/' && expNode.left.type === 'num' && expNode.right.type === 'num') {
      const p = expNode.left.value;
      const q = expNode.right.value;
      if (Number.isInteger(p) && Number.isInteger(q) && q % 2 !== 0) {
        const r = Math.pow(-a, p / q);
        return p % 2 === 0 ? r : -r;
      }
    }
    return NaN;
  }
  return Math.pow(a, b);
}

/** Biên dịch thành hàm một biến (dùng cho vẽ đồ thị). */
export function compile(src: string, variable = 'x'): (x: number) => number {
  const ast = parse(src, { variables: [variable] });
  return (x: number) => {
    const v = evaluate(ast, { [variable]: x });
    return Number.isFinite(v) ? v : NaN;
  };
}

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4 } as const;
const prec = (n: Node): number =>
  n.type === 'bin' ? PREC[n.op] : n.type === 'neg' ? PREC.neg : n.type === 'num' && n.value < 0 ? PREC.neg : 9;
const paren = (s: string) => `\\left(${s}\\right)`;
const LATEX_FN: Partial<Record<FnName, string>> = {
  sin: '\\sin', cos: '\\cos', tan: '\\tan', cot: '\\cot', arcsin: '\\arcsin', arccos: '\\arccos', arctan: '\\arctan', ln: '\\ln', log: '\\log',
};

/** Chuyển cây biểu thức sang LaTeX (hiển thị bằng KaTeX, dùng trong tài liệu). */
export function toLatex(n: Node): string {
  switch (n.type) {
    case 'num':
      return n.raw;
    case 'var':
      return n.name;
    case 'const':
      return n.name === 'pi' ? '\\pi' : 'e';
    case 'neg': {
      const inner = toLatex(n.arg);
      return `-${prec(n.arg) <= PREC['-'] ? paren(inner) : inner}`;
    }
    case 'bin': {
      if (n.op === '/') return `\\frac{${toLatex(n.left)}}{${toLatex(n.right)}}`;
      if (n.op === '^') {
        const base = toLatex(n.left);
        const atomic = n.left.type === 'var' || n.left.type === 'const' || (n.left.type === 'num' && n.left.value >= 0);
        return `${atomic ? base : paren(base)}^{${toLatex(n.right)}}`;
      }
      const p = PREC[n.op];
      const l = toLatex(n.left);
      let r = toLatex(n.right);
      const lp = prec(n.left) < p ? paren(l) : l;
      // a - (b + c), a / (b*c) cần ngoặc bên phải khi cùng độ ưu tiên
      if (prec(n.right) < p || (prec(n.right) === p && (n.op === '-' || n.right.type === 'neg'))) r = paren(r);
      if (n.op === '*') {
        // 2x, 2\sin x, 3\left(x+1\right): viết liền; còn lại dùng \cdot
        const implicit = n.left.type === 'num' && n.right.type !== 'num' && !(n.right.type === 'bin' && n.right.left.type === 'num');
        return implicit ? `${lp}${r}` : `${lp} \\cdot ${r}`;
      }
      return `${lp} ${n.op} ${r}`;
    }
    case 'call': {
      const args = n.args.map(toLatex);
      switch (n.fn) {
        case 'sqrt':
          return `\\sqrt{${args[0]}}`;
        case 'cbrt':
          return `\\sqrt[3]{${args[0]}}`;
        case 'abs':
          return `\\left|${args[0]}\\right|`;
        case 'exp':
          return `e^{${args[0]}}`;
        case 'floor':
          return `\\left\\lfloor ${args[0]}\\right\\rfloor`;
        case 'ceil':
          return `\\left\\lceil ${args[0]}\\right\\rceil`;
        case 'log':
          return args.length === 2 ? `\\log_{${args[0]}}${paren(args[1]!)}` : `\\log${paren(args[0]!)}`;
        default:
          return `${LATEX_FN[n.fn]}${paren(args[0]!)}`;
      }
    }
  }
}
