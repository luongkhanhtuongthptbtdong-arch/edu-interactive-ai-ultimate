import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SLIDE_CSS, SLIDE_H, SLIDE_W, slideHtml, slideImageIds, type Slide, type SlideTheme } from '@edu/document-export/slides';
import { assetUrl } from './api';

// CSS khung slide dùng chung với ứng dụng giáo viên (chèn một lần).
let cssInjected = false;
function ensureCss() {
  if (cssInjected) return;
  const el = document.createElement('style');
  el.textContent = SLIDE_CSS;
  document.head.appendChild(el);
  cssInjected = true;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Một slide (HTML 1920×1080 đã thoát chữ + KaTeX, cùng bộ dựng với ứng dụng giáo viên) thu phóng vừa bề rộng khung. */
export function SlideView({ slide, theme, token, number, total, maxHeight }: {
  slide: Slide; theme: SlideTheme; token: string; number?: number; total?: number; maxHeight?: number;
}) {
  ensureCss();
  const [box, boxW] = useWidth<HTMLDivElement>();
  const [images, setImages] = useState<ReadonlyMap<string, string>>(new Map());
  const keys = slideImageIds(slide).join('|');
  useEffect(() => {
    let alive = true;
    setImages(new Map());
    const list = keys ? keys.split('|') : [];
    void Promise.all(list.map(async (k) => [k, await assetUrl(token, k).catch(() => null)] as const)).then((pairs) => {
      if (alive) setImages(new Map(pairs.filter((p): p is readonly [string, string] => !!p[1])));
    });
    return () => {
      alive = false;
    };
  }, [keys, token]);
  const img = slide.imageId ? (images.get(slide.imageId) ?? null) : null;
  const html = useMemo(() => slideHtml(slide, theme, { number, total, imageSrc: img, images }), [slide, theme, number, total, img, images]);
  const width = maxHeight ? Math.min(boxW, (maxHeight * SLIDE_W) / SLIDE_H) : boxW;
  const scale = width / SLIDE_W;
  return (
    <div ref={box} className="w-full">
      <div className="relative mx-auto overflow-hidden rounded-xl shadow" style={{ width, height: SLIDE_H * scale }} data-testid="slide">
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
