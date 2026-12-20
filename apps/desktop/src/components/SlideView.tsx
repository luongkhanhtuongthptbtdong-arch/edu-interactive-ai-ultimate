import { useEffect, useMemo, useState } from 'react';
import 'katex/dist/katex.min.css';
import { SLIDE_CSS, SLIDE_H, SLIDE_W, slideHtml, type Slide, type SlideTheme } from '@edu/document-export';
import { edu } from '../lib/bridge';

// CSS khung slide dùng chung với bản xuất PowerPoint/PDF (chèn một lần).
let cssInjected = false;
function ensureCss() {
  if (cssInjected) return;
  const el = document.createElement('style');
  el.dataset.eduSlides = '1';
  el.textContent = SLIDE_CSS;
  document.head.appendChild(el);
  cssInjected = true;
}

const imageCache = new Map<string, Promise<string | null>>();
export function useSlideImage(id: string | null): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (!id) return;
    let p = imageCache.get(id);
    if (!p) {
      p = edu()
        .decks.image(id)
        .then((r) => (r.ok ? r.data : null))
        .catch(() => null);
      imageCache.set(id, p);
    }
    void p.then((v) => alive && setSrc(v));
    return () => {
      alive = false;
    };
  }, [id]);
  return src;
}

/** Một slide (HTML 1920×1080 do slideHtml tạo, đã thoát chữ + KaTeX) thu phóng vừa khung rộng `width`. */
export function SlideView({ slide, theme, width, number, total, reveal, className }: {
  slide: Slide; theme: SlideTheme; width: number; number?: number; total?: number; reveal?: boolean; className?: string;
}) {
  ensureCss();
  const imageSrc = useSlideImage(slide.layout === 'image' || slide.layout === 'picture' ? slide.imageId : null);
  const html = useMemo(() => slideHtml(slide, theme, { number, total, reveal, imageSrc }), [slide, theme, number, total, reveal, imageSrc]);
  const scale = width / SLIDE_W;
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`} style={{ width, height: SLIDE_H * scale }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
