import { useEffect, useMemo, useState } from 'react';
import 'katex/dist/katex.min.css';
import { SLIDE_CSS, SLIDE_H, SLIDE_W, slideHtml, slideImageIds, type Slide, type SlideTheme } from '@edu/document-export';
import { edu } from '../lib/bridge';

// CSS khung slide dùng chung với bản xuất PowerPoint/PDF (chèn một lần).
let cssInjected = false;
export function ensureCss() {
  if (cssInjected) return;
  const el = document.createElement('style');
  el.dataset.eduSlides = '1';
  el.textContent = SLIDE_CSS;
  document.head.appendChild(el);
  cssInjected = true;
}

const imageCache = new Map<string, Promise<string | null>>();
function loadImage(id: string): Promise<string | null> {
  let p = imageCache.get(id);
  if (!p) {
    p = edu()
      .decks.image(id)
      .then((r) => (r.ok ? r.data : null))
      .catch(() => null);
    imageCache.set(id, p);
  }
  return p;
}
export function useSlideImage(id: string | null): string | null {
  const m = useSlideImages(id ? [id] : []);
  return id ? (m.get(id) ?? null) : null;
}
/** Ảnh (data URL) theo id cho mọi ảnh của slide; ảnh chưa tải xong thì chưa có trong Map. */
export function useSlideImages(ids: string[]): ReadonlyMap<string, string> {
  const key = ids.join('|');
  const [map, setMap] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let alive = true;
    const list = key ? key.split('|') : [];
    setMap(new Map());
    void Promise.all(list.map(async (id) => [id, await loadImage(id)] as const)).then((pairs) => {
      if (alive) setMap(new Map(pairs.filter((p): p is readonly [string, string] => !!p[1])));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return map;
}

/** Một slide (HTML 1920×1080 do slideHtml tạo, đã thoát chữ + KaTeX) thu phóng vừa khung rộng `width`. */
export function SlideView({ slide, theme, width, number, total, reveal, className }: {
  slide: Slide; theme: SlideTheme; width: number; number?: number; total?: number; reveal?: boolean; className?: string;
}) {
  ensureCss();
  const images = useSlideImages(slideImageIds(slide));
  const imageSrc = slide.imageId ? (images.get(slide.imageId) ?? null) : null;
  const html = useMemo(() => slideHtml(slide, theme, { number, total, reveal, imageSrc, images }), [slide, theme, number, total, reveal, imageSrc, images]);
  const scale = width / SLIDE_W;
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`} style={{ width, height: SLIDE_H * scale }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
