/** Tiện ích XML tối giản: thoát ký tự và phân tích cây XML hợp lệ (MathML do KaTeX sinh ra). */

export const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Ký tự điều khiển không hợp lệ trong XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');

export interface XmlEl {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}
export type XmlNode = XmlEl | string;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e] ?? m;
  });

export function parseXml(src: string): XmlEl {
  let i = 0;
  const root: XmlEl = { name: '#root', attrs: {}, children: [] };
  const stack: XmlEl[] = [root];
  while (i < src.length) {
    if (src[i] === '<') {
      if (src.startsWith('<!--', i)) {
        i = src.indexOf('-->', i) + 3;
        continue;
      }
      if (src.startsWith('<?', i) || src.startsWith('<!', i)) {
        i = src.indexOf('>', i) + 1;
        continue;
      }
      const end = src.indexOf('>', i);
      if (end < 0) throw new Error('XML không hợp lệ');
      const raw = src.slice(i + 1, end);
      i = end + 1;
      if (raw.startsWith('/')) {
        const name = raw.slice(1).trim();
        const top = stack.pop();
        if (!top || top.name !== name) throw new Error(`Thẻ đóng không khớp: ${name}`);
        continue;
      }
      const selfClose = raw.endsWith('/');
      const body = selfClose ? raw.slice(0, -1) : raw;
      const m = /^([^\s/>]+)/.exec(body)!;
      const el: XmlEl = { name: m[1]!, attrs: {}, children: [] };
      for (const a of body.slice(m[0].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) el.attrs[a[1]!] = decode(a[3] ?? a[4] ?? '');
      stack[stack.length - 1]!.children.push(el);
      if (!selfClose) stack.push(el);
    } else {
      const next = src.indexOf('<', i);
      const text = src.slice(i, next < 0 ? src.length : next);
      i = next < 0 ? src.length : next;
      if (text.length) stack[stack.length - 1]!.children.push(decode(text));
    }
  }
  if (stack.length !== 1) throw new Error('XML không hợp lệ: thiếu thẻ đóng');
  return root;
}

export const elements = (el: XmlEl) => el.children.filter((c): c is XmlEl => typeof c !== 'string');
export const textOf = (n: XmlNode): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
