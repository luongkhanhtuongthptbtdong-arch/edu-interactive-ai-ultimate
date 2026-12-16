import { describe, expect, it } from 'vitest';
import {
  ExprError, Fraction, autoYRange, compile, evaluate, findExtrema, findRoots, intersections, parse, samplePoints, segments,
  simplifySqrt, solveLinear, solveLinearSystem, solveQuadratic, toLatex, valueTable,
} from '../src/index.js';

const ev = (s: string, x = 0) => evaluate(parse(s), { x });
const F = (s: string) => Fraction.parse(s);

describe('parse/evaluate', () => {
  it('độ ưu tiên, kết hợp phải, dấu trừ một ngôi', () => {
    expect(ev('2+3*4')).toBe(14);
    expect(ev('2^3^2')).toBe(512);
    expect(ev('-2^2')).toBe(-4);
    expect(ev('(-2)^2')).toBe(4);
    expect(ev('2^-1')).toBe(0.5);
    expect(ev('10-4-3')).toBe(3);
    expect(ev('8/4/2')).toBe(1);
  });
  it('nhân ngầm, hằng số, ký hiệu Unicode', () => {
    expect(ev('2x^2-3x+1', 2)).toBe(3);
    expect(ev('3(x+1)(x-1)', 2)).toBe(9);
    expect(ev('2pi')).toBeCloseTo(2 * Math.PI);
    expect(ev('x² − 1', 3)).toBe(8);
    expect(ev('2·x ÷ 4', 6)).toBe(3);
    expect(ev('√(x)', 9)).toBe(3);
    expect(ev('sin(x)cos(x)', 1)).toBeCloseTo(Math.sin(1) * Math.cos(1));
    expect(ev('|x-5|+|x|', 2)).toBe(5);
    expect(ev('2|x|', -3)).toBe(6);
  });
  it('hàm và tập xác định', () => {
    expect(ev('log(100)')).toBe(2);
    expect(ev('log(2, 8)')).toBeCloseTo(3);
    expect(ev('ln(e)')).toBe(1);
    expect(ev('sqrt(-1)')).toBeNaN();
    expect(ev('ln(0)')).toBeNaN();
    expect(ev('1/x', 0)).toBeNaN();
    expect(ev('x^(1/3)', -8)).toBeCloseTo(-2);
    expect(ev('x^0.5', -4)).toBeNaN();
    expect(ev('cbrt(-27)')).toBe(-3);
  });
  it('báo lỗi rõ ràng', () => {
    expect(() => parse('2+')).toThrow(ExprError);
    expect(() => parse('sin x')).toThrow(/cần dấu ngoặc/);
    expect(() => parse('y+1')).toThrow(/Không nhận ra "y"/);
    expect(() => parse('(x+1')).toThrow(/Thiếu "\)"/);
    expect(() => parse('2 $ 3')).toThrow(/Ký tự không hợp lệ/);
    expect(() => parse('log(1,2,3)')).toThrow(/đối số/);
    expect(() => parse('')).toThrow(/trống/);
  });
  it('không thực thi mã: chỉ chấp nhận ngữ pháp toán', () => {
    expect(() => parse('process.exit(1)')).toThrow(ExprError);
    expect(() => parse('constructor')).toThrow(ExprError);
  });
});

describe('toLatex', () => {
  const L = (s: string) => toLatex(parse(s));
  it('hiển thị chuẩn', () => {
    expect(L('2x^2-3x+1')).toBe('2x^{2} - 3x + 1');
    expect(L('(x+1)/(x-1)')).toBe('\\frac{x + 1}{x - 1}');
    expect(L('sqrt(x+1)')).toBe('\\sqrt{x + 1}');
    expect(L('x-(x-1)')).toBe('x - \\left(x - 1\\right)');
    expect(L('(x+1)^2')).toBe('\\left(x + 1\\right)^{2}');
    expect(L('-x^2')).toBe('-x^{2}');
    expect(L('|x|')).toBe('\\left|x\\right|');
    expect(L('2*3')).toBe('2 \\cdot 3');
    expect(L('sin(pi x)')).toBe('\\sin\\left(\\pi \\cdot x\\right)');
  });
});

describe('phân tích đồ thị', () => {
  it('nghiệm đơn, nghiệm kép, loại tiệm cận', () => {
    expect(findRoots(compile('x^2-5x+6'), -10, 10)).toEqual([2, 3]);
    expect(findRoots(compile('(x-1)^2'), -5, 5)).toEqual([1]);
    expect(findRoots(compile('tan(x)'), 1, 2)).toEqual([]); // chỉ có tiệm cận π/2, không có nghiệm
    expect(findRoots(compile('1/x'), -1, 1)).toEqual([]);
    const r = findRoots(compile('sin(x)'), -1, 7);
    expect(r).toHaveLength(3);
    expect(r[1]).toBeCloseTo(Math.PI, 9);
    expect(findRoots(compile('x^2+1'), -5, 5)).toEqual([]);
  });
  it('cực trị bậc ba', () => {
    const e = findExtrema(compile('x^3-3x'), -3, 3);
    expect(e).toEqual([{ x: -1, y: 2, kind: 'max' }, { x: 1, y: -2, kind: 'min' }]);
    expect(findExtrema(compile('1/x'), -2, 2)).toEqual([]);
  });
  it('giao điểm', () => {
    expect(intersections(compile('x^2'), compile('x+2'), -5, 5)).toEqual([[-1, 1], [2, 4]]);
  });
  it('cắt đoạn tại tiệm cận nhưng không cắt đường dốc liên tục', () => {
    const tan = compile('tan(x)');
    const pts = samplePoints(tan, -3, 3, 600);
    expect(segments(tan, pts, 20).length).toBe(3);
    const steep = compile('100x');
    expect(segments(steep, samplePoints(steep, -1, 1, 50), 5).length).toBe(1);
    const sq = compile('sqrt(x)');
    expect(segments(sq, samplePoints(sq, -1, 1, 100), 2).length).toBe(1);
  });
  it('khoảng y tự động bỏ giá trị cực đoan', () => {
    const [lo, hi] = autoYRange(samplePoints(compile('1/x'), -5, 5, 1001));
    expect(hi).toBeLessThan(100);
    expect(lo).toBeGreaterThan(-100);
  });
  it('bảng giá trị', () => {
    expect(valueTable(compile('x^2'), -1, 1, 0.5)).toEqual([[-1, 1], [-0.5, 0.25], [0, 0], [0.5, 0.25], [1, 1]]);
  });
});

describe('phân số & giải phương trình chính xác', () => {
  it('Fraction', () => {
    expect(F('2/4').toString()).toBe('1/2');
    expect(F('-2.5').toString()).toBe('-5/2');
    expect(F('0,25').toString()).toBe('1/4');
    expect(F('1/-3').toLatex()).toBe('-\\frac{1}{3}');
    expect(F('1/3').add(F('1/6')).toString()).toBe('1/2');
    expect(() => F('abc')).toThrow();
    expect(() => F('1/0')).toThrow();
  });
  it('rút gọn căn', () => {
    expect(simplifySqrt(72n)).toEqual({ k: 6n, m: 2n });
    expect(simplifySqrt(49n)).toEqual({ k: 7n, m: 1n });
  });
  it('bậc hai: hai nghiệm hữu tỉ (Δ\' khi b chẵn)', () => {
    const s = solveQuadratic(F('1'), F('-5'), F('6'));
    expect(s.roots).toEqual(['2', '3']);
    const t = solveQuadratic(F('1'), F('-6'), F('8'));
    expect(t.steps.join(' ')).toContain("\\Delta' = b'^2 - ac");
    expect(t.roots).toEqual(['2', '4']);
  });
  it('bậc hai: nghiệm vô tỉ rút gọn', () => {
    const s = solveQuadratic(F('1'), F('-2'), F('-1')); // 1 ± √2
    expect(s.roots).toEqual(['1 - \\sqrt{2}', '1 + \\sqrt{2}']);
    expect(s.approx[1]).toBeCloseTo(1 + Math.SQRT2, 12);
    const u = solveQuadratic(F('2'), F('3'), F('-1')); // (-3 ± √17)/4
    expect(u.roots).toEqual(['-\\frac{3}{4} - \\frac{\\sqrt{17}}{4}', '-\\frac{3}{4} + \\frac{\\sqrt{17}}{4}']);
    for (const x of u.approx) expect(2 * x * x + 3 * x - 1).toBeCloseTo(0, 12);
    const v = solveQuadratic(F('1'), F('0'), F('-8')); // ±2√2
    expect(v.roots).toEqual(['-2\\sqrt{2}', '2\\sqrt{2}']);
  });
  it('bậc hai: nghiệm kép, vô nghiệm, a âm, hệ số phân số', () => {
    expect(solveQuadratic(F('1'), F('-4'), F('4')).conclusion).toMatch(/nghiệm kép \$x = 2\$/);
    expect(solveQuadratic(F('1'), F('0'), F('1')).roots).toEqual([]);
    expect(solveQuadratic(F('-1'), F('0'), F('4')).roots).toEqual(['-2', '2']);
    const w = solveQuadratic(F('1/2'), F('-1/3'), F('-1'));
    for (const x of w.approx) expect(0.5 * x * x - x / 3 - 1).toBeCloseTo(0, 12);
    expect(solveQuadratic(F('0'), F('2'), F('-4')).roots).toEqual(['2']);
  });
  it('bậc nhất', () => {
    expect(solveLinear(F('0'), F('0')).conclusion).toMatch(/vô số/);
    expect(solveLinear(F('0'), F('3')).conclusion).toMatch(/vô nghiệm/);
    expect(solveLinear(F('3'), F('1')).roots).toEqual(['-\\frac{1}{3}']);
  });
  it('hệ phương trình', () => {
    const r = solveLinearSystem([[F('2'), F('1')], [F('1'), F('-1')]], [F('5'), F('1')]);
    expect(r.kind).toBe('unique');
    expect(r.solution!.map(String)).toEqual(['2', '1']);
    const r3 = solveLinearSystem(
      [[F('1'), F('1'), F('1')], [F('0'), F('2'), F('5')], [F('2'), F('5'), F('-1')]],
      [F('6'), F('-4'), F('27')],
    );
    expect(r3.solution!.map(String)).toEqual(['5', '3', '-2']);
    expect(solveLinearSystem([[F('1'), F('1')], [F('2'), F('2')]], [F('1'), F('3')]).kind).toBe('none');
    expect(solveLinearSystem([[F('1'), F('1')], [F('2'), F('2')]], [F('1'), F('2')]).kind).toBe('infinite');
    const frac = solveLinearSystem([[F('3'), F('2')], [F('1'), F('4')]], [F('1'), F('1')]);
    expect(frac.solution!.map(String)).toEqual(['1/5', '1/5']);
    expect(frac.steps[0]).toContain('\\begin{cases}');
  });
});
