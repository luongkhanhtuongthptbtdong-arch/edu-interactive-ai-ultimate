/**
 * LaTeX → chữ đọc được (Unicode) để đặt vào hộp chữ PowerPoint chỉnh sửa được.
 * Đây là chuyển đổi gần đúng cho công thức phổ thông (phân số, căn, mũ, chỉ số, ký hiệu); công thức phức tạp
 * nên chèn bằng chức năng "Chèn công thức" (ảnh SVG sắc nét do MathJax dựng).
 */

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼',
  infty: '∞', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃',
  to: '→', rightarrow: '→', Rightarrow: '⇒', leftarrow: '←', Leftrightarrow: '⇔', iff: '⇔', perp: '⊥', parallel: '∥', angle: '∠', circ: '∘', degree: '°',
  int: '∫', iint: '∬', oint: '∮', sum: '∑', prod: '∏', partial: '∂', nabla: '∇', ldots: '…', cdots: '⋯', dots: '…', triangle: '△', neg: '¬', land: '∧', lor: '∨',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', log: 'log', ln: 'ln', lim: 'lim', max: 'max', min: 'min', exp: 'exp', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan',
  quad: ' ', qquad: '  ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '{': '{', '}': '}', '%': '%', '$': '$', '&': '&', '#': '#', _: '_',
  left: '', right: '', big: '', Big: '', bigl: '', bigr: '', displaystyle: '', textstyle: '', limits: '', nolimits: '',
  lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', vert: '|', mid: '|', backslash: '\\',
};
const SETS: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' };
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', '′': '′' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', k: 'ₖ', m: 'ₘ' };

class Reader {
  i = 0;
  constructor(public s: string) {}
  peek() {
    return this.s[this.i];
  }
  eof() {
    return this.i >= this.s.length;
  }
}

/** Nhóm {...} hoặc một ký hiệu/lệnh đơn. */
function arg(r: Reader): string {
  while (r.peek() === ' ') r.i++;
  if (r.peek() === '{') {
    r.i++;
    const out = seq(r, '}');
    r.i++;
    return out;
  }
  if (r.peek() === '\\') return command(r);
  const c = r.peek() ?? '';
  r.i++;
  return c;
}

const needsParens = (s: string) => s.length > 1 && !/^[\p{L}\p{N}.,]+$/u.test(s) && !/^\(.*\)$/.test(s);
const wrap = (s: string) => (needsParens(s) ? `(${s})` : s);

function script(base: string, s: string, map: Record<string, string>, mark: string): string {
  const all = [...s].every((ch) => map[ch]);
  return base + (all ? [...s].map((ch) => map[ch]).join('') : `${mark}${s.length > 1 && !/^\(.*\)$/.test(s) ? `(${s})` : s}`);
}

function command(r: Reader): string {
  r.i++; // '\'
  let name = '';
  if (/[a-zA-Z]/.test(r.peek() ?? '')) while (/[a-zA-Z]/.test(r.peek() ?? '')) name += r.s[r.i++];
  else name = r.s[r.i++] ?? '';
  switch (name) {
    case 'frac':
    case 'dfrac':
    case 'tfrac': {
      const a = arg(r);
      const b = arg(r);
      return `${wrap(a)}/${wrap(b)}`;
    }
    case 'sqrt': {
      let n = '';
      if (r.peek() === '[') {
        r.i++;
        n = seq(r, ']');
        r.i++;
      }
      const a = arg(r);
      const root = n === '3' ? '∛' : n === '4' ? '∜' : n ? `${script('', n, SUP, '^')}√` : '√';
      return `${root}${wrap(a)}`;
    }
    case 'mathbb':
    case 'Bbb': {
      const a = arg(r);
      return SETS[a] ?? a;
    }
    case 'text':
    case 'mathrm':
    case 'textbf':
    case 'mathbf':
    case 'mathit':
    case 'operatorname':
      return arg(r);
    case 'overline':
    case 'bar':
      return `${arg(r)}\u0305`;
    case 'vec':
    case 'overrightarrow':
      return `${arg(r)}\u20D7`;
    case 'hat':
      return `${arg(r)}\u0302`;
    case 'widehat':
      return `∠${arg(r)}`;
    case 'begin':
    case 'end':
      arg(r);
      return '';
    default:
      return SYMBOLS[name] ?? name;
  }
}

function seq(r: Reader, stop?: string): string {
  let out = '';
  while (!r.eof() && r.peek() !== stop) {
    const c = r.peek()!;
    if (c === '\\') {
      const save = r.i;
      if (r.s[r.i + 1] === '\\') {
        r.i += 2;
        out += '; ';
        continue;
      }
      const cmd = command(r);
      out += cmd;
      // Thêm khoảng trắng sau toán tử chữ (sin x).
      if (/^[a-z]{2,}$/.test(cmd) && r.peek() !== '(' && r.peek() !== '^' && r.peek() !== '_' && /[a-zA-Z0-9\\]/.test(r.peek() ?? '')) out += ' ';
      if (r.i === save) r.i++;
    } else if (c === '^') {
      r.i++;
      out = script(out, arg(r), SUP, '^');
    } else if (c === '_') {
      r.i++;
      out = script(out, arg(r), SUB, '_');
    } else if (c === '{') {
      r.i++;
      out += seq(r, '}');
      r.i++;
    } else if (c === '&') {
      r.i++;
      out += ' ';
    } else if (c === "'") {
      r.i++;
      out += '′';
    } else if (c === '~') {
      r.i++;
      out += ' ';
    } else {
      r.i++;
      out += c;
    }
  }
  return out;
}

/** Một công thức LaTeX → chữ Unicode. */
export function latexToText(latex: string): string {
  return seq(new Reader(latex)).replace(/\s+/g, ' ').trim();
}

/** Văn bản có $...$ / $$...$$ → chữ thuần (công thức đã chuyển sang Unicode). */
export function mathTextToPlain(text: string): string {
  return text.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_m, a: string | undefined, b: string | undefined) => latexToText(a ?? b ?? ''));
}
