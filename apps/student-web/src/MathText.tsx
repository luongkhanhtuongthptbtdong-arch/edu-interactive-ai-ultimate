import { Fragment, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/** Hiển thị văn bản có công thức LaTeX $...$ (inline) và $$...$$ (khối) bằng KaTeX; lỗi cú pháp hiển thị đỏ, không làm vỡ trang. */
export function MathText({ text, className }: { text: string; className?: string }) {
  const parts = useMemo(() => {
    const out: { math: boolean; display: boolean; s: string }[] = [];
    const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ math: false, display: false, s: text.slice(last, m.index) });
      out.push({ math: true, display: m[1] !== undefined, s: (m[1] ?? m[2])! });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ math: false, display: false, s: text.slice(last) });
    return out;
  }, [text]);
  return (
    <span className={`whitespace-pre-wrap ${className ?? ''}`}>
      {parts.map((p, i) =>
        p.math ? (
          <span
            key={i}
            // KaTeX tự escape nội dung; trustedTypes/HTML từ thư viện đã được kiểm soát (trust: false).
            dangerouslySetInnerHTML={{ __html: katex.renderToString(p.s, { displayMode: p.display, throwOnError: false, trust: false, strict: 'ignore', output: 'htmlAndMathml' }) }}
          />
        ) : (
          <Fragment key={i}>{p.s}</Fragment>
        ),
      )}
    </span>
  );
}
