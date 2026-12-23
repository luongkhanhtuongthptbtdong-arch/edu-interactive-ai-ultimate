import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { SLIDE_H, SLIDE_W, THEME_COLORS, slideHtml, slideImageIds, type Slide, type SlideElement, type SlideTheme } from '@edu/document-export';
import { ensureCss, useSlideImages } from '../SlideView';

export type TextField = 'title' | 'subtitle' | 'body' | 'body2';
type Box = { x: number; y: number; w: number; h: number };
type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const HANDLES: Exclude<Handle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CURSOR: Record<Handle, string> = { move: 'move', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
const FIELD_LABEL: Record<TextField, string> = { title: 'Tiêu đề', subtitle: 'Dòng phụ', body: 'Nội dung', body2: 'Cột phải' };

/** Ô chữ theo bố cục có thể bấm đúp để gõ trực tiếp trên slide. */
const FIELD_SELECTORS: [TextField, string][] = [
  ['title', 'h1'],
  ['subtitle', '.sub'],
  ['body', '.body:not(.col2)'],
  ['body2', '.body.col2'],
];

/**
 * Khung soạn slide trực tiếp (giống PowerPoint): slide vẽ bằng đúng bộ dựng dùng khi trình chiếu/xuất;
 * lớp phía trên cho phép chọn, kéo, đổi cỡ phần tử tự do (có đường gióng căn giữa/mép), bấm đúp để gõ chữ ngay trên slide.
 */
export function SlideCanvas({ slide, theme, width, number, total, selected, onSelect, onBegin, onElement, onSlide, onFieldFocus }: {
  slide: Slide;
  theme: SlideTheme;
  width: number;
  number?: number;
  total?: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Bắt đầu một thao tác (kéo, gõ…) — ghi một mốc hoàn tác. */
  onBegin: () => void;
  onElement: (id: string, patch: Partial<SlideElement>) => void;
  onSlide: (patch: Partial<Slide>) => void;
  onFieldFocus: (f: TextField) => void;
}) {
  ensureCss();
  const images = useSlideImages(slideImageIds(slide));
  const imageSrc = slide.imageId ? (images.get(slide.imageId) ?? null) : null;
  const html = useMemo(() => slideHtml(slide, theme, { number, total, imageSrc, images, placeholders: true }), [slide, theme, number, total, imageSrc, images]);
  const scale = width / SLIDE_W;
  const stage = useRef<HTMLDivElement>(null);
  const [fields, setFields] = useState<{ f: TextField; box: Box }[]>([]);
  const [editing, setEditing] = useState<{ kind: 'el'; id: string } | { kind: 'field'; f: TextField; box: Box } | null>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const th = THEME_COLORS[theme];

  // Đo vị trí các ô chữ theo bố cục (toạ độ slide) sau mỗi lần vẽ.
  useLayoutEffect(() => {
    const root = stage.current?.querySelector('.edu-slide');
    if (!root) return;
    const r0 = root.getBoundingClientRect();
    const k = r0.width / SLIDE_W || 1;
    const out: { f: TextField; box: Box }[] = [];
    for (const [f, sel] of FIELD_SELECTORS) {
      const el = root.querySelector(`:scope > ${sel}`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const box = { x: (r.left - r0.left) / k, y: (r.top - r0.top) / k, w: r.width / k, h: r.height / k };
      // Ô nội dung: vùng gõ kéo tới gần chân slide để dễ bấm.
      if (f === 'body' || f === 'body2') box.h = Math.max(box.h, SLIDE_H - 110 - box.y);
      out.push({ f, box });
    }
    setFields(out);
  }, [html, width]);

  const S = (b: Box): CSSProperties => ({ left: b.x * scale, top: b.y * scale, width: b.w * scale, height: b.h * scale });

  const drag = (e: RPointerEvent, el: SlideElement, mode: Handle) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(el.id);
    if (editing) return;
    onBegin();
    const sx = e.clientX;
    const sy = e.clientY;
    const o = { x: el.x, y: el.y, w: el.w, h: el.h };
    const ratio = o.w / o.h;
    const others = slide.elements.filter((x) => x.id !== el.id);
    const vs = [0, SLIDE_W / 2, SLIDE_W, ...others.flatMap((x) => [x.x, x.x + x.w / 2, x.x + x.w])];
    const hs = [0, SLIDE_H / 2, SLIDE_H, ...others.flatMap((x) => [x.y, x.y + x.h / 2, x.y + x.h])];
    const tol = 6 / scale;
    let raf = 0;
    const move = (ev: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const dx = (ev.clientX - sx) / scale;
        const dy = (ev.clientY - sy) / scale;
        let { x, y, w, h } = o;
        const gv: number[] = [];
        const gh: number[] = [];
        if (mode === 'move') {
          x += dx;
          y += dy;
          if (!ev.altKey) {
            // Gióng mép trái/giữa/phải (dọc) và trên/giữa/dưới (ngang) với slide và phần tử khác.
            const snapX = [0, w / 2, w].flatMap((off) => vs.map((v) => ({ d: v - (x + off), v }))).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
            if (snapX && Math.abs(snapX.d) < tol) {
              x += snapX.d;
              gv.push(snapX.v);
            }
            const snapY = [0, h / 2, h].flatMap((off) => hs.map((v) => ({ d: v - (y + off), v }))).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
            if (snapY && Math.abs(snapY.d) < tol) {
              y += snapY.d;
              gh.push(snapY.v);
            }
          }
        } else {
          const minW = 20;
          const minH = el.kind === 'shape' && el.shape === 'line' ? 2 : 16;
          if (mode.includes('e')) w = Math.max(minW, o.w + dx);
          if (mode.includes('w')) w = Math.max(minW, o.w - dx);
          if (mode.includes('s')) h = Math.max(minH, o.h + dy);
          if (mode.includes('n')) h = Math.max(minH, o.h - dy);
          // Ảnh kéo ở góc giữ nguyên tỉ lệ (giữ Shift với mọi phần tử).
          if ((el.kind === 'image' || ev.shiftKey) && mode.length === 2) h = w / ratio;
          if (mode.includes('w')) x = o.x + (o.w - w);
          if (mode.includes('n')) y = o.y + (o.h - h);
        }
        setGuides({ v: gv, h: gh });
        const r = (n: number) => Math.round(n);
        onElement(el.id, { x: r(x), y: r(y), w: r(w), h: r(h) });
      });
    };
    const up = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      setGuides({ v: [], h: [] });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  };

  const editingEl = editing?.kind === 'el' ? slide.elements.find((x) => x.id === editing.id) : undefined;
  const fieldValue = (f: TextField) => slide[f];

  return (
    <div
      className="relative select-none overflow-hidden rounded-lg border border-slate-300 shadow-md dark:border-navy-700"
      style={{ width, height: SLIDE_H * scale }}
      onPointerDown={() => {
        setEditing(null);
        onSelect(null);
      }}
      data-testid="slide-canvas"
    >
      <div ref={stage} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }} dangerouslySetInnerHTML={{ __html: html }} />

      {/* Ô chữ theo bố cục: bấm để sửa ở bảng bên phải, bấm đúp để gõ trực tiếp */}
      {fields.map(({ f, box }) => (
        <div
          key={f}
          role="button"
          aria-label={`${FIELD_LABEL[f]} (bấm đúp để gõ)`}
          className="absolute cursor-text rounded-sm hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-500"
          style={S(box)}
          onPointerDown={(e) => {
            e.stopPropagation();
            onSelect(null);
            onFieldFocus(f);
          }}
          onDoubleClick={() => {
            onBegin();
            setEditing({ kind: 'field', f, box });
          }}
        />
      ))}

      {/* Phần tử tự do */}
      {slide.elements.map((el) => {
        const sel = el.id === selected;
        const box = el.kind === 'shape' && el.shape === 'line' ? { ...el, y: el.y - 8, h: Math.max(el.h, 4) + 16 } : el;
        return (
          <div
            key={el.id}
            role="button"
            aria-label={el.kind === 'image' ? 'Ảnh' : el.kind === 'shape' ? 'Hình' : `Hộp chữ: ${el.text.slice(0, 30)}`}
            aria-pressed={sel}
            className={`absolute ${sel ? 'outline outline-2 outline-sky-500' : 'hover:outline hover:outline-1 hover:outline-sky-400'}`}
            style={{ ...S(box), cursor: 'move' }}
            onPointerDown={(e) => drag(e, el, 'move')}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (el.kind === 'image') return;
              onBegin();
              setEditing({ kind: 'el', id: el.id });
            }}
          >
            {sel &&
              !editing &&
              HANDLES.filter((h) => !(el.kind === 'shape' && el.shape === 'line' && h !== 'e' && h !== 'w')).map((h) => (
                <span
                  key={h}
                  aria-hidden
                  onPointerDown={(e) => drag(e, el, h)}
                  className="absolute h-2.5 w-2.5 rounded-sm border border-sky-600 bg-white"
                  style={{
                    cursor: CURSOR[h],
                    left: h.includes('w') ? -5 : h.includes('e') ? 'calc(100% - 5px)' : 'calc(50% - 5px)',
                    top: h.includes('n') ? -5 : h.includes('s') ? 'calc(100% - 5px)' : 'calc(50% - 5px)',
                  }}
                />
              ))}
          </div>
        );
      })}

      {/* Đường gióng khi kéo */}
      {guides.v.map((v, i) => <div key={`v${i}`} className="pointer-events-none absolute top-0 h-full w-px bg-pink-500" style={{ left: v * scale }} />)}
      {guides.h.map((h, i) => <div key={`h${i}`} className="pointer-events-none absolute left-0 h-px w-full bg-pink-500" style={{ top: h * scale }} />)}

      {/* Gõ trực tiếp trên slide */}
      {editingEl && (
        <textarea
          autoFocus
          aria-label="Gõ chữ trên slide"
          className="absolute z-10 resize-none overflow-hidden border-2 border-sky-500 p-0 outline-none"
          style={{
            ...S(editingEl.kind === 'shape' ? { x: editingEl.x + 20, y: editingEl.y + 12, w: editingEl.w - 40, h: editingEl.h - 24 } : editingEl),
            fontFamily: 'Arial, sans-serif',
            fontSize: editingEl.fontSize * scale,
            lineHeight: 1.2,
            fontWeight: editingEl.bold ? 700 : 400,
            fontStyle: editingEl.italic ? 'italic' : 'normal',
            textAlign: editingEl.align,
            color: `#${editingEl.color || (editingEl.kind === 'shape' && editingEl.fill ? 'FFFFFF' : th.text)}`,
            background: `#${editingEl.fill || th.bg}`,
          }}
          value={editingEl.text}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onElement(editingEl.id, { text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(null);
          }}
          onBlur={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'field' && (
        <textarea
          autoFocus
          aria-label={`Gõ ${FIELD_LABEL[editing.f].toLowerCase()}`}
          className="absolute z-10 resize-none border-2 border-sky-500 p-0 outline-none"
          style={{
            ...S(editing.box),
            fontFamily: 'Arial, sans-serif',
            fontSize: (editing.f === 'title' ? (slide.layout === 'title' || slide.layout === 'section' ? 80 : 60) : 40) * scale,
            fontWeight: editing.f === 'title' ? 700 : 400,
            lineHeight: 1.25,
            textAlign: editing.f === 'title' && (slide.layout === 'title' || slide.layout === 'section') ? 'center' : editing.f === 'subtitle' ? 'center' : 'left',
            color: `#${editing.f === 'title' ? th.title : th.text}`,
            background: `#${th.bg}`,
          }}
          value={fieldValue(editing.f)}
          placeholder={editing.f === 'body' || editing.f === 'body2' ? 'Mỗi dòng một đoạn; "- " đầu dòng là gạch đầu dòng; công thức $x^2$' : FIELD_LABEL[editing.f]}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onSlide({ [editing.f]: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || (e.key === 'Enter' && (editing.f === 'title' || editing.f === 'subtitle') && !e.shiftKey)) {
              e.preventDefault();
              setEditing(null);
            }
          }}
          onBlur={() => setEditing(null)}
        />
      )}
    </div>
  );
}
