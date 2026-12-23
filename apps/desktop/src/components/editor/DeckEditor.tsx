import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, BringToFront, Circle, Copy, FileDown, Image as ImageIcon, ImagePlus, Italic,
  ListChecks, Minus, MoveRight, Play, Plus, Presentation, QrCode, Redo2, Save, SendToBack, Sigma, Smartphone, Sparkles, Square, Star,
  Trash2, Triangle, Type, Underline, Undo2, X,
} from 'lucide-react';
import { ITEM_LABELS, SUBJECTS, type LiveItemType } from '@edu/ai-engine';
import {
  activitySlide, blankSlide, isInteractiveSlide, newSlideId, SHAPE_LABELS, SLIDE_H, SLIDE_LAYOUT_LABELS, SLIDE_LAYOUTS, SLIDE_W, slideElementSchema,
  type Deck, type ShapeKind, type Slide, type SlideElement, type SlideLayout,
} from '@edu/document-export';
import { MODULES } from '@edu/shared';
import { edu, local } from '../../lib/bridge';
import { Alert, Modal, Spinner } from '../ui';
import { SlideView } from '../SlideView';
import { LibraryPicker } from '../LibraryPicker';
import { BankBrowser } from '../BankBrowser';
import { ActivityEditor, blankItem } from '../ActivityEditor';
import { AiSlideQuestions } from '../AiSlideQuestions';
import { ClassPresenter, activityProblems } from '../ClassPresenter';
import { SlideCanvas, type TextField } from './SlideCanvas';
import { AiDeckDialog } from './AiDeckDialog';
import { LocalAddinCard } from '../AddinCard';

/** Hoạt động tương tác thêm nhanh (kiểu ClassPoint). */
const QUICK_ACTIVITIES: LiveItemType[] = ['mcq', 'true_false', 'short_answer', 'word_cloud', 'poll', 'open_text'];
const PALETTE = ['000000', 'FFFFFF', '0B1F3A', '1E293B', '64748B', 'D4A017', 'E0B43A', 'DC2626', 'EA580C', '16A34A', '0EA5E9', '2563EB', '7C3AED', 'DB2777'];
const FONT_SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 88, 104, 120, 144];
const SHAPE_ICONS: Record<ShapeKind, typeof Square> = { rect: Square, roundRect: Square, ellipse: Circle, triangle: Triangle, arrow: MoveRight, star: Star, line: Minus };
type Tab = 'home' | 'insert' | 'design' | 'interact' | 'ai' | 'show';
const TABS: [Tab, string][] = [['home', 'Trang đầu'], ['insert', 'Chèn'], ['design', 'Thiết kế'], ['interact', 'Tương tác'], ['ai', 'AI'], ['show', 'Trình chiếu']];
const short = (t: LiveItemType) => ITEM_LABELS[t].replace(/ \(.*\)$/, '');

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(800);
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

const newElement = (kind: SlideElement['kind'], patch: Partial<SlideElement>): SlideElement =>
  slideElementSchema.parse({ id: newSlideId(), kind, x: 560, y: 420, w: 800, h: 140, ...patch });

/** Nút trên thanh công cụ (ribbon): biểu tượng to + nhãn, giống PowerPoint. */
function RB({ icon: Icon, label, onClick, disabled, active, accent, title }: {
  icon: typeof Plus; label: string; onClick: () => void; disabled?: boolean; active?: boolean; accent?: boolean; title?: string;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex min-w-[3.6rem] flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[11px] leading-tight transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? 'bg-sky-100 text-sky-900 dark:bg-navy-700 dark:text-white' : accent ? 'bg-gold-100 text-navy-900 hover:bg-gold-200' : 'hover:bg-slate-100 dark:hover:bg-navy-800'
      }`}
    >
      <Icon className="h-5 w-5" />
      <span className="max-w-[6.5rem] text-center">{label}</span>
    </button>
  );
}
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col border-r border-slate-200 px-2 last:border-r-0 dark:border-navy-800">
      <div className="flex flex-1 flex-wrap items-start gap-0.5">{children}</div>
      <div className="mt-0.5 text-center text-[10px] text-slate-400">{label}</div>
    </div>
  );
}
function Swatches({ value, onPick, allowNone, label }: { value: string; onPick: (c: string) => void; allowNone?: boolean; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      {allowNone && (
        <button type="button" title="Không màu" aria-label={`${label}: không màu`} onClick={() => onPick('')}
          className={`h-5 w-5 rounded border text-[10px] leading-none text-red-500 ${value === '' ? 'ring-2 ring-sky-500' : 'border-slate-300'}`}>⨯</button>
      )}
      {PALETTE.map((c) => (
        <button key={c} type="button" title={`#${c}`} aria-label={`${label} #${c}`} onClick={() => onPick(c)}
          className={`h-5 w-5 rounded border border-slate-300 ${value.toUpperCase() === c ? 'ring-2 ring-sky-500' : ''}`} style={{ background: `#${c}` }} />
      ))}
      <input aria-label={`${label} (mã màu)`} className="input h-6 w-20 px-1 py-0 font-mono text-xs" value={value} maxLength={6}
        onChange={(e) => /^[0-9A-Fa-f]{0,6}$/.test(e.target.value) && (e.target.value.length === 6 || e.target.value === '') && onPick(e.target.value.toUpperCase())} placeholder="RRGGBB" />
    </div>
  );
}

/**
 * Trình soạn bài trình chiếu giao diện kiểu PowerPoint: thanh công cụ dạng thẻ (Trang đầu, Chèn, Thiết kế, Tương tác, AI, Trình chiếu),
 * danh sách slide bên trái (kéo thả để sắp xếp), slide soạn trực tiếp ở giữa (kéo/đổi cỡ, gõ chữ ngay trên slide), bảng định dạng bên phải,
 * ghi chú người trình bày bên dưới. Có hoàn tác/làm lại và phím tắt quen thuộc.
 */
export function DeckEditor({ initial, onClose }: {
  initial: { id: string | null; deck: Deck; notice?: { kind: 'success' | 'warn'; text: string }; openAi?: boolean; present?: 'qr' };
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [id, setId] = useState(initial.id);
  const [deck, setDeck] = useState<Deck>(initial.deck);
  const [sel, setSel] = useState(0);
  const [elSel, setElSel] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [dirty, setDirty] = useState(initial.id === null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'warn'; text: string; path?: string } | null>(initial.notice ?? null);
  const [presenting, setPresenting] = useState<{ start: number; qr: boolean } | null>(initial.present === 'qr' ? { start: 0, qr: true } : null);
  const [imgPick, setImgPick] = useState<'layout' | 'element' | null>(null);
  const [quizPick, setQuizPick] = useState(false);
  const [aiQ, setAiQ] = useState(false);
  const [aiDeck, setAiDeck] = useState(!!initial.openAi);
  const [addinOpen, setAddinOpen] = useState(false);
  const [focusField, setFocusField] = useState<TextField | null>(null);
  const [canvasRef, canvasW] = useWidth<HTMLDivElement>();
  const undo = useRef<Deck[]>([]);
  const redo = useRef<Deck[]>([]);
  const clip = useRef<SlideElement | null>(null);
  const deckRef = useRef(deck);
  deckRef.current = deck;

  const idx = Math.min(sel, deck.slides.length - 1);
  const slide = deck.slides[idx]!;
  const element = slide.elements.find((e) => e.id === elSel) ?? null;

  // ---- Trạng thái + hoàn tác ----
  const snapshot = useCallback(() => {
    undo.current.push(deckRef.current);
    if (undo.current.length > 100) undo.current.shift();
    redo.current = [];
  }, []);
  /** Thay đổi một bước (có mốc hoàn tác). */
  const commit = (next: Deck) => {
    snapshot();
    setDeck(next);
    setDirty(true);
  };
  /** Cập nhật liên tục trong một thao tác đã có mốc (kéo, gõ). */
  const live = (next: Deck) => {
    setDeck(next);
    setDirty(true);
  };
  const doUndo = () => {
    const prev = undo.current.pop();
    if (!prev) return;
    redo.current.push(deckRef.current);
    setDeck(prev);
    setDirty(true);
  };
  const doRedo = () => {
    const nx = redo.current.pop();
    if (!nx) return;
    undo.current.push(deckRef.current);
    setDeck(nx);
    setDirty(true);
  };

  const withSlide = (d: Deck, i: number, patch: Partial<Slide>): Deck => ({ ...d, slides: d.slides.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const updSlide = (patch: Partial<Slide>, mode: 'commit' | 'live' = 'commit') => (mode === 'commit' ? commit : live)(withSlide(deck, idx, patch));
  const updElement = (eid: string, patch: Partial<SlideElement>, mode: 'commit' | 'live' = 'live') =>
    (mode === 'commit' ? commit : live)(withSlide(deck, idx, { elements: slide.elements.map((e) => (e.id === eid ? { ...e, ...patch } : e)) }));
  const addElement = (e: SlideElement) => {
    commit(withSlide(deck, idx, { elements: [...slide.elements, e] }));
    setElSel(e.id);
  };
  const removeElement = (eid: string) => {
    commit(withSlide(deck, idx, { elements: slide.elements.filter((e) => e.id !== eid) }));
    setElSel(null);
  };
  const reorder = (eid: string, to: 'front' | 'back') => {
    const e = slide.elements.find((x) => x.id === eid);
    if (!e) return;
    const rest = slide.elements.filter((x) => x.id !== eid);
    commit(withSlide(deck, idx, { elements: to === 'front' ? [...rest, e] : [e, ...rest] }));
  };
  const insertSlides = (s: Slide | Slide[]) => {
    const arr = Array.isArray(s) ? s : [s];
    commit({ ...deck, slides: [...deck.slides.slice(0, idx + 1), ...arr, ...deck.slides.slice(idx + 1)] });
    setSel(idx + 1);
    setElSel(null);
  };
  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= deck.slides.length || from === to) return;
    const slides = deck.slides.slice();
    const [m] = slides.splice(from, 1);
    slides.splice(to, 0, m!);
    commit({ ...deck, slides });
    setSel(to);
  };
  const deleteSlide = () => {
    if (deck.slides.length <= 1) return;
    commit({ ...deck, slides: deck.slides.filter((_, i) => i !== idx) });
    setSel(Math.max(0, idx - 1));
    setElSel(null);
  };
  const go = (i: number) => {
    setSel(Math.max(0, Math.min(deck.slides.length - 1, i)));
    setElSel(null);
    setFocusField(null);
  };

  // ---- Chèn ----
  const addText = (text = 'Nhập nội dung', patch: Partial<SlideElement> = {}) => addElement(newElement('text', { text, ...patch }));
  const addFormula = () => addText('$y = ax^2 + bx + c$', { fontSize: 56, align: 'center', x: 460, y: 440, w: 1000, h: 140 });
  const addShape = (shape: ShapeKind) =>
    addElement(
      shape === 'line'
        ? newElement('shape', { shape, x: 660, y: 540, w: 600, h: 6, stroke: '0B1F3A', strokeWidth: 6 })
        : newElement('shape', { shape, x: 760, y: 400, w: shape === 'ellipse' || shape === 'star' ? 360 : 440, h: 280, fill: shape === 'star' ? 'D4A017' : '0B1F3A', text: '', align: 'center', valign: 'middle', fontSize: 36 }),
    );
  const addImage = (imageId: string, w0: number, h0: number) => {
    const k = Math.min(960 / w0, 640 / h0, 1.5);
    const w = Math.round(w0 * k), h = Math.round(h0 * k);
    addElement(newElement('image', { imageId, x: Math.round((SLIDE_W - w) / 2), y: Math.round((SLIDE_H - h) / 2) + 40, w, h }));
  };
  const imageFromComputer = async () => {
    try {
      const r = await local(edu().decks.pickImage());
      if (r) addImage(r.id, r.width, r.height);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };
  const addActivity = (t: LiveItemType) => {
    insertSlides({ ...activitySlide(blankItem(t), short(t)), notes: '' });
    setTab('interact');
  };

  // ---- Lưu / xuất ----
  const save = async () => {
    setBusy('save');
    setMsg(null);
    const problems = activityProblems(deck);
    if (problems.length) {
      setBusy(null);
      return setMsg({ kind: 'error', text: `Chưa lưu được: ${problems.slice(0, 3).join(' ')}` });
    }
    try {
      const newId = await local(edu().decks.save(id, deck));
      setId(newId);
      setDirty(false);
      setMsg({ kind: 'success', text: 'Đã lưu bài trình chiếu.' });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const exportAs = async (fmt: 'pptx' | 'pdf') => {
    setBusy(fmt);
    setMsg(null);
    try {
      if (fmt === 'pptx') {
        const r = await local(edu().decks.exportPptx(deck));
        if (r)
          setMsg({
            kind: r.warnings.length ? 'warn' : 'success',
            path: r.path,
            text: `Đã xuất PowerPoint.${r.mathImages ? ` ${r.mathImages} đoạn có công thức được chèn dạng ảnh (mã LaTeX nằm trong ghi chú slide).` : ''}${r.warnings.length ? ` ${r.warnings.join(' ')}` : ''}`,
          });
      } else {
        const r = await local(edu().decks.exportPdf(deck));
        if (r) setMsg({ kind: 'success', path: r.path, text: 'Đã xuất PDF (mỗi slide một trang 16:9).' });
      }
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const present = (start: number, qr = false) => {
    const problems = qr ? activityProblems(deck) : [];
    if (problems.length) return setMsg({ kind: 'error', text: `Cần sửa trước khi mở lớp: ${problems.slice(0, 3).join(' ')}` });
    setPresenting({ start, qr });
  };

  // ---- Phím tắt ----
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e: KeyboardEvent) => {
    if (presenting || aiDeck || aiQ || quizPick || imgPick || e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === 'z' && !e.shiftKey) return (e.preventDefault(), doUndo());
    if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) return (e.preventDefault(), doRedo());
    if (ctrl && k === 's') return (e.preventDefault(), void save());
    if (e.key === 'F5') return (e.preventDefault(), present(e.shiftKey ? idx : 0));
    if (element) {
      if (e.key === 'Delete' || e.key === 'Backspace') return (e.preventDefault(), removeElement(element.id));
      if (ctrl && k === 'c') return void (clip.current = element);
      if (ctrl && k === 'd') return (e.preventDefault(), addElement({ ...element, id: newSlideId(), x: element.x + 30, y: element.y + 30 }));
      const step = e.shiftKey ? 20 : 4;
      const d = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
      if (d) {
        e.preventDefault();
        return updElement(element.id, { x: element.x + d[0]!, y: element.y + d[1]! }, 'commit');
      }
      if (e.key === 'Escape') return setElSel(null);
    } else {
      if (k === 'arrowdown' || k === 'pagedown') return (e.preventDefault(), go(idx + 1));
      if (k === 'arrowup' || k === 'pageup') return (e.preventDefault(), go(idx - 1));
      if (ctrl && k === 'd') return (e.preventDefault(), insertSlides({ ...slide, id: newSlideId() }));
    }
    if (ctrl && k === 'v' && clip.current) {
      e.preventDefault();
      addElement({ ...clip.current, id: newSlideId(), x: clip.current.x + 30, y: clip.current.y + 30 });
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  // Dán ảnh từ bộ nhớ tạm (ảnh chụp màn hình, ảnh sao chép từ trình duyệt) thành ảnh trên slide.
  const pasteRef = useRef<(e: ClipboardEvent) => void>(() => undefined);
  pasteRef.current = (e: ClipboardEvent) => {
    const t = e.target as HTMLElement;
    if (presenting || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
    const file = [...(e.clipboardData?.files ?? [])].find((f) => /^image\/(png|jpeg)$/.test(f.type));
    if (!file) return;
    e.preventDefault();
    const rd = new FileReader();
    rd.onload = () => {
      const url = String(rd.result);
      const im = new Image();
      im.onload = () =>
        void local(edu().decks.savePageImage(url))
          .then((imgId) => addImage(imgId, im.naturalWidth, im.naturalHeight))
          .catch((err: Error) => setMsg({ kind: 'error', text: err.message }));
      im.src = url;
    };
    rd.readAsDataURL(file);
  };
  useEffect(() => {
    const h = (e: ClipboardEvent) => pasteRef.current(e);
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, []);

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const fontStep = (d: 1 | -1) => {
    if (!element) return;
    const cur = element.fontSize;
    const next = d > 0 ? (FONT_SIZES.find((f) => f > cur) ?? cur) : ([...FONT_SIZES].reverse().find((f) => f < cur) ?? cur);
    updElement(element.id, { fontSize: next }, 'commit');
  };
  const textEl = element && element.kind !== 'image' ? element : null;

  // ---------------- Thanh công cụ ----------------
  const ribbon: Record<Tab, ReactNode> = {
    home: (
      <>
        <Group label="Slide">
          <RB icon={Plus} label="Slide mới" onClick={() => insertSlides(blankSlide('content'))} />
          <label className="flex flex-col text-[11px]">
            <select aria-label="Slide mới theo mẫu" className="input h-7 w-36 px-1 py-0 text-xs" value="" onChange={(e) => e.target.value && insertSlides(blankSlide(e.target.value as SlideLayout))}>
              <option value="">Bố cục slide mới…</option>
              {SLIDE_LAYOUTS.filter((l) => l !== 'quiz' && l !== 'activity').map((l) => <option key={l} value={l}>{SLIDE_LAYOUT_LABELS[l]}</option>)}
            </select>
          </label>
        </Group>
        <Group label="Chỉnh sửa">
          <RB icon={Undo2} label="Hoàn tác" onClick={doUndo} disabled={!undo.current.length} title="Hoàn tác (Ctrl+Z)" />
          <RB icon={Redo2} label="Làm lại" onClick={doRedo} disabled={!redo.current.length} title="Làm lại (Ctrl+Y)" />
        </Group>
        <Group label="Chèn nhanh">
          <RB icon={Type} label="Hộp chữ" onClick={() => addText()} />
          <RB icon={Sigma} label="Công thức" onClick={addFormula} />
        </Group>
        <Group label="Phông chữ (phần tử đang chọn)">
          <div className="flex items-center gap-1">
            <select aria-label="Cỡ chữ" className="input h-7 w-16 px-1 py-0 text-xs" disabled={!textEl} value={textEl?.fontSize ?? ''} onChange={(e) => textEl && updElement(textEl.id, { fontSize: Number(e.target.value) }, 'commit')}>
              {textEl && !FONT_SIZES.includes(textEl.fontSize) && <option value={textEl.fontSize}>{textEl.fontSize}</option>}
              {FONT_SIZES.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <button type="button" className="btn-ghost h-7 px-1.5 py-0 text-xs" disabled={!textEl} onClick={() => fontStep(1)} aria-label="Tăng cỡ chữ">A+</button>
            <button type="button" className="btn-ghost h-7 px-1.5 py-0 text-xs" disabled={!textEl} onClick={() => fontStep(-1)} aria-label="Giảm cỡ chữ">A−</button>
          </div>
          <div className="flex items-center gap-0.5">
            {([['bold', Bold, 'Đậm'], ['italic', Italic, 'Nghiêng'], ['underline', Underline, 'Gạch chân']] as const).map(([k, Icon, lb]) => (
              <button key={k} type="button" aria-label={lb} title={lb} disabled={!textEl} aria-pressed={!!textEl?.[k]}
                className={`rounded p-1 disabled:opacity-40 ${textEl?.[k] ? 'bg-sky-100 dark:bg-navy-700' : 'hover:bg-slate-100 dark:hover:bg-navy-800'}`}
                onClick={() => textEl && updElement(textEl.id, { [k]: !textEl[k] }, 'commit')}><Icon className="h-4 w-4" /></button>
            ))}
            {([['left', AlignLeft, 'Căn trái'], ['center', AlignCenter, 'Căn giữa'], ['right', AlignRight, 'Căn phải']] as const).map(([a, Icon, lb]) => (
              <button key={a} type="button" aria-label={lb} title={lb} disabled={!textEl} aria-pressed={textEl?.align === a}
                className={`rounded p-1 disabled:opacity-40 ${textEl?.align === a ? 'bg-sky-100 dark:bg-navy-700' : 'hover:bg-slate-100 dark:hover:bg-navy-800'}`}
                onClick={() => textEl && updElement(textEl.id, { align: a }, 'commit')}><Icon className="h-4 w-4" /></button>
            ))}
          </div>
        </Group>
        <Group label="Sắp xếp">
          <RB icon={BringToFront} label="Lên trên cùng" disabled={!element} onClick={() => element && reorder(element.id, 'front')} />
          <RB icon={SendToBack} label="Xuống dưới cùng" disabled={!element} onClick={() => element && reorder(element.id, 'back')} />
          <RB icon={Trash2} label="Xóa phần tử" disabled={!element} onClick={() => element && removeElement(element.id)} />
        </Group>
      </>
    ),
    insert: (
      <>
        <Group label="Chữ">
          <RB icon={Type} label="Hộp chữ" onClick={() => addText()} />
          <RB icon={Sigma} label="Công thức" onClick={addFormula} title="Hộp chữ có công thức LaTeX, ví dụ $\frac{a}{b}$" />
        </Group>
        <Group label="Hình ảnh">
          <RB icon={ImagePlus} label="Ảnh từ máy" onClick={() => void imageFromComputer()} />
          <RB icon={ImageIcon} label="Ảnh thư viện" onClick={() => setImgPick('element')} />
        </Group>
        <Group label="Hình">
          {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => <RB key={k} icon={SHAPE_ICONS[k]} label={SHAPE_LABELS[k]} onClick={() => addShape(k)} />)}
        </Group>
        <Group label="Slide">
          <RB icon={Square} label="Slide trống" onClick={() => insertSlides(blankSlide('blank'))} />
          <RB icon={ListChecks} label="Câu hỏi từ ngân hàng" onClick={() => setQuizPick(true)} />
        </Group>
      </>
    ),
    design: (
      <>
        <Group label="Giao diện">
          {(['light', 'navy'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={deck.theme === t} onClick={() => commit({ ...deck, theme: t })}
              className={`flex flex-col items-center gap-0.5 rounded-md p-1 text-[11px] ${deck.theme === t ? 'ring-2 ring-sky-500' : 'hover:bg-slate-100 dark:hover:bg-navy-800'}`}>
              <span className={`relative block h-9 w-16 overflow-hidden rounded border ${t === 'light' ? 'bg-white' : 'bg-[#0B1F3A]'}`}>
                <span className="absolute left-0 top-0 h-1 w-full bg-[#D4A017]" />
                <span className={`absolute left-1.5 top-3 h-1.5 w-9 rounded ${t === 'light' ? 'bg-[#0B1F3A]' : 'bg-white'}`} />
                <span className="absolute left-1.5 top-6 h-1 w-6 rounded bg-[#D4A017]" />
              </span>
              {t === 'light' ? 'Sáng' : 'Tối'}
            </button>
          ))}
        </Group>
        <Group label="Bố cục slide này">
          <select aria-label="Bố cục slide này" className="input h-8 w-48 py-0 text-xs" value={slide.layout} onChange={(e) => {
            const layout = e.target.value as SlideLayout;
            updSlide({
              layout,
              quiz: layout === 'quiz' && !slide.quiz ? { question: '', options: ['', '', '', ''], answerIndex: 0 } : slide.quiz,
              activity: layout === 'activity' && !slide.activity ? blankItem('mcq') : slide.activity,
            });
          }}>{SLIDE_LAYOUTS.map((l) => <option key={l} value={l}>{SLIDE_LAYOUT_LABELS[l]}</option>)}</select>
        </Group>
      </>
    ),
    interact: (
      <>
        <Group label="Học sinh trả lời trên điện thoại">
          {QUICK_ACTIVITIES.map((t) => <RB key={t} icon={Smartphone} label={short(t)} onClick={() => addActivity(t)} />)}
        </Group>
        <Group label="Câu hỏi có sẵn / AI">
          <RB icon={ListChecks} label="Câu hỏi từ ngân hàng" onClick={() => setQuizPick(true)} />
          <RB icon={Sparkles} label="AI tạo câu hỏi từ slide" accent onClick={() => setAiQ(true)} />
        </Group>
        <Group label="Lớp học">
          <RB icon={QrCode} label="Mở lớp – hiện QR" accent onClick={() => present(idx, true)} />
        </Group>
      </>
    ),
    ai: (
      <>
        <Group label="Soạn bằng AI">
          <RB icon={Sparkles} label="AI soạn cả bài trình chiếu" accent onClick={() => setAiDeck(true)} />
          <RB icon={Sparkles} label="AI tạo câu hỏi từ slide" onClick={() => setAiQ(true)} />
          <RB icon={FileDown} label="Soạn giáo án AI" onClick={() => (!dirty || window.confirm('Rời trình soạn? Thay đổi chưa lưu sẽ mất.')) && navigate(MODULES.find((m) => m.id === 'lesson-ai')!.path)} />
        </Group>
      </>
    ),
    show: (
      <>
        <Group label="Trình chiếu">
          <RB icon={Play} label="Từ đầu" onClick={() => present(0)} title="Trình chiếu từ đầu (F5)" />
          <RB icon={Play} label="Từ slide này" onClick={() => present(idx)} title="Trình chiếu từ slide hiện tại (Shift+F5)" />
          <RB icon={QrCode} label="Mở lớp – hiện QR" accent onClick={() => present(idx, true)} />
        </Group>
        <Group label="Xuất">
          <RB icon={Presentation} label="Xuất PowerPoint" disabled={!!busy} onClick={() => void exportAs('pptx')} />
          <RB icon={FileDown} label="Xuất PDF" disabled={!!busy} onClick={() => void exportAs('pdf')} />
        </Group>
        <Group label="Dạy bằng PowerPoint">
          <RB icon={Presentation} label="Cài PowerPoint Add-in" onClick={() => setAddinOpen(true)} title="Cài nút EDU INTERACTIVE vào PowerPoint để điều khiển lớp ngay trong PowerPoint" />
        </Group>
      </>
    ),
  };

  // ---------------- Bảng định dạng ----------------
  const elementPane = element && (
    <div className="space-y-3 text-sm" aria-label="Định dạng phần tử">
      <div className="flex items-center gap-1">
        <b className="mr-auto">{element.kind === 'image' ? 'Ảnh' : element.kind === 'shape' ? SHAPE_LABELS[element.shape] : 'Hộp chữ'}</b>
        <button className="btn-ghost px-2 py-1" aria-label="Nhân bản phần tử" title="Nhân bản (Ctrl+D)" onClick={() => addElement({ ...element, id: newSlideId(), x: element.x + 30, y: element.y + 30 })}><Copy className="h-4 w-4" /></button>
        <button className="btn-ghost px-2 py-1 text-red-600" aria-label="Xóa phần tử" title="Xóa (Delete)" onClick={() => removeElement(element.id)}><Trash2 className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {(['x', 'y', 'w', 'h'] as const).map((k) => (
          <label key={k}><span className="label">{{ x: 'Trái', y: 'Trên', w: 'Rộng', h: 'Cao' }[k]}</span>
            <input type="number" className="input px-1 py-1 text-xs" value={element[k]} onFocus={snapshot} onChange={(e) => updElement(element.id, { [k]: Math.max(k === 'w' || k === 'h' ? 4 : -1920, Number(e.target.value) || 0) })} /></label>
        ))}
      </div>
      {element.kind !== 'image' && (
        <>
          {!(element.kind === 'shape' && element.shape === 'line') && (
            <label className="block"><span className="label">Chữ ("- " đầu dòng = gạch đầu dòng, $...$ = công thức)</span>
              <textarea className="input min-h-24 font-mono text-sm" value={element.text} onFocus={snapshot} onChange={(e) => updElement(element.id, { text: e.target.value })} /></label>
          )}
          <div><span className="label">Màu chữ</span><Swatches label="Màu chữ" value={element.color} allowNone onPick={(c) => updElement(element.id, { color: c }, 'commit')} /></div>
          <div className="flex gap-2">
            <label className="flex-1"><span className="label">Căn dọc</span>
              <select className="input py-1 text-xs" value={element.valign} onChange={(e) => updElement(element.id, { valign: e.target.value as SlideElement['valign'] }, 'commit')}>
                <option value="top">Trên</option><option value="middle">Giữa</option><option value="bottom">Dưới</option></select></label>
            {element.kind === 'shape' && (
              <label className="flex-1"><span className="label">Kiểu hình</span>
                <select className="input py-1 text-xs" value={element.shape} onChange={(e) => updElement(element.id, { shape: e.target.value as ShapeKind }, 'commit')}>
                  {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((k) => <option key={k} value={k}>{SHAPE_LABELS[k]}</option>)}</select></label>
            )}
          </div>
        </>
      )}
      {element.kind !== 'image' && !(element.kind === 'shape' && element.shape === 'line') && (
        <div><span className="label">Màu nền</span><Swatches label="Màu nền" value={element.fill} allowNone onPick={(c) => updElement(element.id, { fill: c }, 'commit')} /></div>
      )}
      {element.kind !== 'image' && (
        <div>
          <span className="label">{element.kind === 'shape' && element.shape === 'line' ? 'Màu đường kẻ' : 'Viền'}</span>
          <Swatches label="Màu viền" value={element.stroke} allowNone onPick={(c) => updElement(element.id, { stroke: c, strokeWidth: element.strokeWidth || 4 }, 'commit')} />
          <label className="mt-1 flex items-center gap-2 text-xs">Độ dày
            <input type="range" min={0} max={24} value={element.strokeWidth} onPointerDown={snapshot} onChange={(e) => updElement(element.id, { strokeWidth: Number(e.target.value) })} aria-label="Độ dày viền" /> {element.strokeWidth}px</label>
        </div>
      )}
      {element.kind === 'image' && (
        <button className="btn-ghost w-full" onClick={() => setImgPick('element')}><ImageIcon className="h-4 w-4" /> Thay ảnh từ thư viện</button>
      )}
      <p className="text-xs text-slate-500">Kéo để di chuyển (giữ Alt để tắt gióng), kéo ô vuông nhỏ để đổi cỡ (giữ Shift giữ tỉ lệ). Mũi tên: dịch 4px; Shift+mũi tên: 20px.</p>
    </div>
  );

  const slidePane = (
    <section className="space-y-3" aria-label="Nội dung slide">
      <label><span className="label">Bố cục</span>
        <select className="input" value={slide.layout} onChange={(e) => {
          const layout = e.target.value as SlideLayout;
          updSlide({
            layout,
            quiz: layout === 'quiz' && !slide.quiz ? { question: '', options: ['', '', '', ''], answerIndex: 0 } : slide.quiz,
            activity: layout === 'activity' && !slide.activity ? blankItem('mcq') : slide.activity,
          });
        }}>{SLIDE_LAYOUTS.map((l) => <option key={l} value={l}>{SLIDE_LAYOUT_LABELS[l]}</option>)}</select></label>
      {slide.layout !== 'blank' && (
        <label><span className="label">Tiêu đề</span><input className="input" autoFocus={focusField === 'title'} value={slide.title} onFocus={snapshot} onChange={(e) => updSlide({ title: e.target.value }, 'live')} /></label>
      )}
      {(slide.layout === 'title' || slide.layout === 'section') && (
        <label><span className="label">Dòng phụ</span><input className="input" autoFocus={focusField === 'subtitle'} value={slide.subtitle} onFocus={snapshot} onChange={(e) => updSlide({ subtitle: e.target.value }, 'live')} /></label>
      )}
      {(slide.layout === 'content' || slide.layout === 'two_column' || slide.layout === 'image') && (
        <label><span className="label">{slide.layout === 'two_column' ? 'Cột trái' : 'Nội dung'}</span>
          <textarea className="input min-h-40 font-mono text-sm" autoFocus={focusField === 'body'} value={slide.body} onFocus={snapshot} onChange={(e) => updSlide({ body: e.target.value }, 'live')}
            placeholder={'Mỗi dòng một đoạn.\n- Dòng bắt đầu bằng "- " là gạch đầu dòng\nCông thức trong dòng: $x^2$\n$$\\frac{a}{b}$$ (dòng riêng: công thức khối)'} /></label>
      )}
      {slide.layout === 'two_column' && (
        <label><span className="label">Cột phải</span><textarea className="input min-h-32 font-mono text-sm" autoFocus={focusField === 'body2'} value={slide.body2} onFocus={snapshot} onChange={(e) => updSlide({ body2: e.target.value }, 'live')} /></label>
      )}
      {slide.layout === 'activity' && <ActivityEditor value={slide.activity} onChange={(activity) => updSlide({ activity })} />}
      {slide.layout === 'picture' && (
        <div className="space-y-2">
          <button className="btn-ghost" onClick={() => setImgPick('layout')}><ImageIcon className="h-4 w-4" /> {slide.imageId ? 'Đổi ảnh' : 'Chọn ảnh từ thư viện'}</button>
          <label><span className="label">Văn bản của trang (không hiển thị — dùng cho AI tạo câu hỏi)</span>
            <textarea className="input min-h-28 text-sm" value={slide.body} onFocus={snapshot} onChange={(e) => updSlide({ body: e.target.value }, 'live')} /></label>
        </div>
      )}
      {slide.layout === 'image' && (
        <div className="space-y-2">
          <button className="btn-ghost" onClick={() => setImgPick('layout')}><ImageIcon className="h-4 w-4" /> {slide.imageId ? 'Đổi ảnh' : 'Chọn ảnh từ thư viện'}</button>
          <label><span className="label">Chú thích ảnh</span><input className="input" value={slide.imageCaption} onFocus={snapshot} onChange={(e) => updSlide({ imageCaption: e.target.value }, 'live')} /></label>
        </div>
      )}
      {slide.layout === 'quiz' && slide.quiz && (
        <div className="space-y-2">
          <label><span className="label">Câu hỏi</span><textarea className="input min-h-20" value={slide.quiz.question} onChange={(e) => updSlide({ quiz: { ...slide.quiz!, question: e.target.value } })} /></label>
          {slide.quiz.options.map((o, i) => (
            <div key={i} className="flex items-center gap-1">
              <input type="radio" name="answer" aria-label={`Đáp án đúng ${'ABCDEF'[i]}`} checked={slide.quiz!.answerIndex === i} onChange={() => updSlide({ quiz: { ...slide.quiz!, answerIndex: i } })} />
              <b className="w-5">{'ABCDEF'[i]}.</b>
              <input className="input" aria-label={`Phương án ${'ABCDEF'[i]}`} value={o} onChange={(e) => updSlide({ quiz: { ...slide.quiz!, options: slide.quiz!.options.map((x, j) => (j === i ? e.target.value : x)) } })} />
              <button className="btn-ghost" aria-label={`Xóa phương án ${'ABCDEF'[i]}`} disabled={slide.quiz!.options.length <= 2} onClick={() => {
                const options = slide.quiz!.options.filter((_, j) => j !== i);
                const a = slide.quiz!.answerIndex;
                updSlide({ quiz: { ...slide.quiz!, options, answerIndex: a === i ? 0 : a > i ? a - 1 : a } });
              }}><X className="h-3 w-3" /></button>
            </div>
          ))}
          {slide.quiz.options.length < 6 && <button className="btn-ghost text-xs" onClick={() => updSlide({ quiz: { ...slide.quiz!, options: [...slide.quiz!.options, ''] } })}><Plus className="h-3 w-3" /> Thêm phương án</button>}
        </div>
      )}
      <p className="text-xs text-slate-500">Mẹo: bấm đúp vào tiêu đề/nội dung trên slide để gõ trực tiếp. Thẻ <b>Chèn</b> để thêm hộp chữ, ảnh, hình; thẻ <b>Tương tác</b> để thêm câu hỏi học sinh trả lời trên điện thoại.</p>
    </section>
  );

  return (
    <div className="-m-6 flex h-[calc(100vh-4.25rem)] min-h-[560px] flex-col bg-slate-100 dark:bg-navy-950">
      {/* Thanh tiêu đề */}
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-navy-800 dark:bg-navy-900">
        <button className="btn-ghost px-2" onClick={() => (!dirty || window.confirm('Bỏ các thay đổi chưa lưu?')) && onClose()} aria-label="Đóng trình soạn"><X className="h-4 w-4" /></button>
        <label className="min-w-56 flex-1"><span className="label">Tên bài trình chiếu</span><input className="input py-1.5" value={deck.title} onFocus={snapshot} onChange={(e) => live({ ...deck, title: e.target.value })} /></label>
        <label><span className="label">Môn</span><select className="input py-1.5" value={deck.subject} onChange={(e) => commit({ ...deck, subject: e.target.value })}>{['', ...SUBJECTS].map((s) => <option key={s} value={s}>{s || '—'}</option>)}</select></label>
        <label><span className="label">Lớp</span><select className="input py-1.5" value={deck.grade ?? ''} onChange={(e) => commit({ ...deck, grade: e.target.value ? Number(e.target.value) : null })}><option value="">—</option>{Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <button className="btn-primary" onClick={() => void save()} disabled={!!busy} title="Lưu (Ctrl+S)">{busy === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} Lưu{dirty ? ' *' : ''}</button>
        <button className="btn-accent" onClick={() => present(idx)} title="Trình chiếu toàn màn hình; bấm “Mở lớp” trên thanh công cụ để học sinh quét QR"><Play className="h-4 w-4" /> Trình chiếu + lớp học</button>
        <button className="btn-accent" onClick={() => present(idx, true)} title="Mở lớp và hiện mã QR ngay để học sinh vào"><QrCode className="h-4 w-4" /> QR vào lớp</button>
      </div>

      {/* Ribbon */}
      <div className="border-b border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-900">
        <div role="tablist" aria-label="Thanh công cụ" className="flex gap-1 px-2 pt-1">
          {TABS.map(([t, lb]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-t-md px-3 py-1 text-sm ${tab === t ? 'border-b-2 border-gold-500 font-semibold text-navy-900 dark:text-white' : 'text-slate-500 hover:text-navy-800 dark:hover:text-slate-200'} ${t === 'ai' ? 'text-gold-700' : ''}`}>{lb}</button>
          ))}
        </div>
        <div role="tabpanel" aria-label={TABS.find((x) => x[0] === tab)![1]} className="flex min-h-[4.6rem] items-stretch overflow-x-auto px-1 py-1">{ribbon[tab]}</div>
      </div>

      {msg && (
        <div className="px-3 pt-2">
          <Alert kind={msg.kind}>
            {msg.text} {msg.path && <button className="underline" onClick={() => void edu().exports.open(msg.path!)}>Mở tệp</button>}
            <button className="float-right text-xs underline" onClick={() => setMsg(null)}>Ẩn</button>
          </Alert>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[11.5rem_minmax(0,1fr)_20rem] gap-0">
        {/* Danh sách slide */}
        <div className="flex min-h-0 flex-col border-r border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center gap-0.5 border-b border-slate-200 p-1 dark:border-navy-800">
            <button className="btn-ghost px-1.5 py-1" aria-label="Thêm slide" title="Thêm slide" onClick={() => insertSlides(blankSlide('content'))}><Plus className="h-4 w-4" /></button>
            <button className="btn-ghost px-1.5 py-1" aria-label="Nhân bản slide" title="Nhân bản slide (Ctrl+D)" onClick={() => insertSlides({ ...slide, id: newSlideId(), elements: slide.elements.map((e) => ({ ...e, id: newSlideId() })) })}><Copy className="h-4 w-4" /></button>
            <button className="btn-ghost px-1.5 py-1" aria-label="Lên" onClick={() => moveSlide(idx, idx - 1)} disabled={idx === 0}><ArrowUp className="h-4 w-4" /></button>
            <button className="btn-ghost px-1.5 py-1" aria-label="Xuống" onClick={() => moveSlide(idx, idx + 1)} disabled={idx === deck.slides.length - 1}><ArrowDown className="h-4 w-4" /></button>
            <button className="btn-ghost px-1.5 py-1 text-red-600" aria-label="Xóa slide" disabled={deck.slides.length <= 1} onClick={deleteSlide}><Trash2 className="h-4 w-4" /></button>
          </div>
          <aside className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2" aria-label="Danh sách slide">
            {deck.slides.map((s, i) => (
              <button key={s.id} onClick={() => go(i)} aria-label={`Slide ${i + 1}`} aria-current={i === idx}
                draggable onDragStart={() => setDragFrom(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragFrom !== null) moveSlide(dragFrom, i); setDragFrom(null); }}
                className={`flex w-full gap-1 rounded-lg border-2 p-1 text-left ${i === idx ? 'border-gold-500 bg-gold-50 dark:bg-navy-800' : 'border-transparent hover:border-slate-300 dark:hover:border-navy-700'}`}>
                <span className="w-4 shrink-0 text-right text-xs text-slate-500">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <SlideView slide={s} theme={deck.theme} width={132} className="rounded border border-slate-200 dark:border-navy-800" />
                  {isInteractiveSlide(s) ? (
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] text-gold-700"><Smartphone className="h-3 w-3" aria-label="Học sinh trả lời trên điện thoại" />
                      {s.layout === 'activity' && s.activity ? short(s.activity.type) : 'Câu hỏi'}</span>
                  ) : (
                    <span className="mt-0.5 block text-[10px] text-slate-400">{SLIDE_LAYOUT_LABELS[s.layout]}</span>
                  )}
                </span>
              </button>
            ))}
          </aside>
        </div>

        {/* Slide đang soạn + ghi chú */}
        <section className="flex min-h-0 min-w-0 flex-col overflow-y-auto p-4">
          <div ref={canvasRef} className="mx-auto w-full max-w-[1200px]">
            <SlideCanvas
              slide={slide}
              theme={deck.theme}
              width={canvasW}
              number={idx + 1}
              total={deck.slides.length}
              selected={elSel}
              onSelect={(eid) => {
                setElSel(eid);
                if (eid) setFocusField(null);
              }}
              onBegin={snapshot}
              onElement={(eid, patch) => updElement(eid, patch)}
              onSlide={(patch) => updSlide(patch, 'live')}
              onFieldFocus={(f) => setFocusField(f)}
            />
            <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
              <span data-testid="slide-number">Slide {idx + 1} / {deck.slides.length}</span>
              <span>{slide.layout === 'activity' && slide.activity ? `Hoạt động: ${short(slide.activity.type)} — học sinh trả lời trên điện thoại` : SLIDE_LAYOUT_LABELS[slide.layout]}</span>
            </div>
            <label className="mt-2 block"><span className="label">Ghi chú người trình bày</span>
              <textarea className="input min-h-16 text-sm" placeholder="Bấm để thêm ghi chú (học sinh không thấy)" value={slide.notes} onFocus={snapshot} onChange={(e) => updSlide({ notes: e.target.value }, 'live')} /></label>
          </div>
        </section>

        {/* Bảng định dạng */}
        <aside className="min-h-0 overflow-y-auto border-l border-slate-200 bg-white p-3 dark:border-navy-800 dark:bg-navy-900" aria-label="Định dạng">
          <div className="mb-2 flex items-center gap-1 text-sm">
            <b className="mr-auto">{element ? 'Định dạng' : `Slide ${idx + 1}/${deck.slides.length}`}</b>
            {element && <button className="text-xs underline" onClick={() => setElSel(null)}>Về nội dung slide</button>}
          </div>
          {element ? elementPane : slidePane}
          {!element && slide.elements.length > 0 && (
            <div className="mt-3 border-t border-slate-200 pt-2 text-xs dark:border-navy-800">
              <div className="label">Phần tử trên slide ({slide.elements.length})</div>
              <ul className="space-y-0.5">
                {slide.elements.map((e) => (
                  <li key={e.id}><button className="w-full truncate rounded px-1 text-left hover:bg-slate-100 dark:hover:bg-navy-800" onClick={() => setElSel(e.id)}>
                    {e.kind === 'image' ? '🖼 Ảnh' : e.kind === 'shape' ? `◼ ${SHAPE_LABELS[e.shape]}` : `T ${e.text.split('\n')[0]!.slice(0, 40) || '(trống)'}`}</button></li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {imgPick && (
        <LibraryPicker title={imgPick === 'element' ? 'Chèn ảnh từ thư viện' : 'Chọn ảnh cho slide'} kind="image" onClose={() => setImgPick(null)} onPick={(it) => {
          if (imgPick === 'layout') updSlide({ imageId: it.id, imageCaption: slide.imageCaption || it.title });
          else if (element?.kind === 'image') updElement(element.id, { imageId: it.id }, 'commit');
          else addImage(it.id, 1600, 1000);
          setImgPick(null);
        }} />
      )}
      {quizPick && (
        <Modal title="Thêm slide câu hỏi từ ngân hàng" onClose={() => setQuizPick(false)}>
          <BankBrowser pickedKeys={new Set()} addLabel={(n) => `Thêm ${n} slide câu hỏi`} onAdd={(items) => {
            insertSlides(items.map((it, i) => activitySlide(it.question, `Câu hỏi ${i + 1}`)));
            setQuizPick(false);
          }} />
        </Modal>
      )}
      {aiQ && <AiSlideQuestions deck={deck} index={idx} onClose={() => setAiQ(false)} onInsert={(qs) => {
        insertSlides(qs.map((q, i) => activitySlide(q, `Câu hỏi ${i + 1}`)));
        setAiQ(false);
      }} />}
      {aiDeck && (
        <AiDeckDialog
          initial={{ subject: deck.subject, grade: deck.grade, topic: deck.title === 'Bài trình chiếu mới' ? '' : deck.title }}
          onClose={() => setAiDeck(false)}
          onCreate={(d, notice) => {
            const isEmpty = deck.slides.length <= 1 && !deck.slides[0]!.body && deck.slides[0]!.elements.length === 0;
            if (isEmpty || window.confirm('Thay bài đang soạn bằng bài AI vừa tạo? (Chọn "Hủy" để chèn các slide AI vào sau slide hiện tại.)')) {
              commit(d);
              setSel(0);
            } else insertSlides(d.slides);
            setElSel(null);
            setMsg(notice);
            setAiDeck(false);
          }}
        />
      )}
      {addinOpen && (
        <Modal title="PowerPoint Add-in" onClose={() => setAddinOpen(false)}>
          <LocalAddinCard defaultOpen />
        </Modal>
      )}
      {presenting && (
        <ClassPresenter deck={deck} start={presenting.start} openClass={presenting.qr} onClose={(i) => {
          setSel(i);
          setPresenting(null);
        }} />
      )}
    </div>
  );
}
