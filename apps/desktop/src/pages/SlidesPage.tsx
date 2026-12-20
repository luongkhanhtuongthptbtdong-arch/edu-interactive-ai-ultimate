import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, FileDown, FilePlus2, FileUp, Image as ImageIcon, ListChecks, Play, Plus, Presentation, Save, Smartphone, Sparkles, Trash2, X } from 'lucide-react';
import { ITEM_LABELS, SUBJECTS, type LiveItemType } from '@edu/ai-engine';
import {
  activitySlide, blankSlide, isInteractiveSlide, newSlideId, SLIDE_LAYOUT_LABELS, SLIDE_LAYOUTS, SLIDE_THEMES,
  type Deck, type Slide, type SlideLayout,
} from '@edu/document-export';
import { edu, local } from '../lib/bridge';
import { Alert, Modal, PageHeader, Spinner } from '../components/ui';
import { SlideView } from '../components/SlideView';
import { LibraryPicker } from '../components/LibraryPicker';
import { BankBrowser } from '../components/BankBrowser';
import { ActivityEditor, blankItem } from '../components/ActivityEditor';
import { AiSlideQuestions } from '../components/AiSlideQuestions';
import { ClassPresenter, activityProblems } from '../components/ClassPresenter';
import { presentationToSlides } from '../lib/pdf-import';
import { fmtDate } from '../lib/format';

/** Thêm nhanh slide hoạt động (kiểu ClassPoint). */
const QUICK_ACTIVITIES: LiveItemType[] = ['mcq', 'true_false', 'short_answer', 'word_cloud', 'poll', 'open_text'];

type DeckRow = { id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string };

export function SlidesPage() {
  const [rows, setRows] = useState<DeckRow[] | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; deck: Deck; notice?: { kind: 'success' | 'warn'; text: string } } | null>(null);
  const [lessonPick, setLessonPick] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ done: number; total: number } | null>(null);

  const refresh = useCallback(() => local(edu().decks.list()).then(setRows).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const open = async (id: string) => {
    try {
      const r = await local(edu().decks.get(id));
      setEditing({ id: r.id, deck: r.deck });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const create = () =>
    setEditing({
      id: null,
      deck: { title: 'Bài trình chiếu mới', subject: 'Toán', grade: 10, theme: 'light', slides: [{ ...blankSlide('title'), title: 'Tên bài học', subtitle: 'Môn – Lớp' }] },
    });
  // Nhập bài giảng có sẵn: PowerPoint (.pptx, .ppt) hoặc PDF.
  const fromFile = async () => {
    setErr(null);
    try {
      const pick = edu().decks.pickPresentation();
      setPdf({ done: 0, total: 0 });
      const f = await local(pick);
      if (!f) return;
      const r = await presentationToSlides(f, (done, total) => setPdf({ done, total }));
      const title = f.fileName.replace(/\.(pptx?|pdf)$/i, '').slice(0, 300) || 'Bài giảng';
      setEditing({
        id: null,
        deck: { title, subject: '', grade: null, theme: 'light', slides: r.slides },
        notice: r.notices.length ? { kind: r.warn ? 'warn' : 'success', text: r.notices.join(' ') } : undefined,
      });
    } catch (e) {
      setErr(`Không nhập được bài giảng: ${(e as Error).message}`);
    } finally {
      setPdf(null);
    }
  };
  const fromLesson = async (lessonId: string) => {
    setLessonPick(false);
    try {
      setEditing({ id: null, deck: await local(edu().decks.fromLesson(lessonId)) });
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (editing)
    return (
      <Editor
        initial={editing}
        onClose={() => {
          setEditing(null);
          void refresh();
        }}
      />
    );

  return (
    <div>
      <PageHeader
        title="Thiết kế bài trình chiếu"
        subtitle="Soạn slide có công thức, hình ảnh và hoạt động tương tác (trắc nghiệm, đám mây từ, bình chọn...); trình chiếu kèm lớp học — học sinh quét QR, nhận slide và trả lời trên điện thoại; xuất PowerPoint (.pptx) và PDF."
        actions={
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => void fromFile()} disabled={!!pdf} title="Chọn tệp PowerPoint (.pptx, .ppt) hoặc PDF">
              {pdf ? <Spinner /> : <FileUp className="h-4 w-4" />} {pdf ? (pdf.total ? `Đang nhập ${pdf.done}/${pdf.total} slide` : 'Đang mở bài giảng…') : 'Nhập bài giảng (PowerPoint, PDF)'}
            </button>
            <button className="btn-ghost" onClick={() => setLessonPick(true)}><FilePlus2 className="h-4 w-4" /> Tạo từ giáo án</button>
            <button className="btn-primary" onClick={create}><Plus className="h-4 w-4" /> Bài trình chiếu mới</button>
          </div>
        }
      />
      {err && <Alert kind="error">{err}</Alert>}
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Alert>Chưa có bài trình chiếu. Bấm "Bài trình chiếu mới", "Tạo từ giáo án", hoặc "Nhập bài giảng (PowerPoint, PDF)" để dùng bài PowerPoint có sẵn.</Alert>
      ) : (
        <div className="card">
          <table className="table">
            <thead><tr><th>Tên bài</th><th>Môn / lớp</th><th>Số slide</th><th>Cập nhật</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><button className="font-semibold text-navy-700 underline dark:text-gold-400" onClick={() => void open(r.id)}>{r.title}</button></td>
                  <td>{r.subject} {r.grade ?? ''}</td>
                  <td>{r.slideCount}</td>
                  <td>{fmtDate(r.updatedAt)}</td>
                  <td className="text-right">
                    <button className="btn-ghost" aria-label={`Xóa ${r.title}`} onClick={async () => {
                      if (!window.confirm(`Xóa bài trình chiếu "${r.title}"?`)) return;
                      await local(edu().decks.delete(r.id)).catch((e: Error) => setErr(e.message));
                      void refresh();
                    }}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lessonPick && <LessonPicker onPick={(id) => void fromLesson(id)} onClose={() => setLessonPick(false)} />}
    </div>
  );
}

function LessonPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<{ id: string; title: string; subject: string; grade: number }[] | null>(null);
  useEffect(() => {
    void local(edu().lessons.list()).then(setItems);
  }, []);
  return (
    <Modal title="Tạo bài trình chiếu từ giáo án" onClose={onClose}>
      <p className="mb-2 text-sm text-slate-500">Chỉ dùng nội dung đã có trong giáo án (mục tiêu, hoạt động, phiếu học tập, câu hỏi thảo luận); hướng dẫn cho giáo viên đưa vào ghi chú slide.</p>
      {!items ? <Spinner /> : items.length === 0 ? <Alert>Chưa có giáo án đã lưu.</Alert> : (
        <ul className="divide-y divide-slate-200 dark:divide-navy-800">
          {items.map((l) => (
            <li key={l.id}><button className="w-full px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-navy-800" onClick={() => onPick(l.id)}>{l.title} <span className="text-xs text-slate-500">— {l.subject} {l.grade}</span></button></li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

// ---------------- Trình soạn ----------------

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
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

function Editor({ initial, onClose }: { initial: { id: string | null; deck: Deck; notice?: { kind: 'success' | 'warn'; text: string } }; onClose: () => void }) {
  const [id, setId] = useState(initial.id);
  const [deck, setDeck] = useState<Deck>(initial.deck);
  const [sel, setSel] = useState(0);
  const [dirty, setDirty] = useState(initial.id === null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'warn'; text: string; path?: string } | null>(initial.notice ?? null);
  const [presenting, setPresenting] = useState<number | null>(null);
  const [imgPick, setImgPick] = useState(false);
  const [quizPick, setQuizPick] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [previewRef, previewW] = useWidth<HTMLDivElement>();

  const slide = deck.slides[Math.min(sel, deck.slides.length - 1)]!;
  const change = (d: Partial<Deck>) => {
    setDeck((x) => ({ ...x, ...d }));
    setDirty(true);
  };
  const updSlide = (patch: Partial<Slide>) => change({ slides: deck.slides.map((s, i) => (i === sel ? { ...s, ...patch } : s)) });
  const insert = (s: Slide | Slide[]) => {
    const arr = Array.isArray(s) ? s : [s];
    const slides = [...deck.slides.slice(0, sel + 1), ...arr, ...deck.slides.slice(sel + 1)];
    change({ slides });
    setSel(sel + 1);
  };
  const move = (d: -1 | 1) => {
    const j = sel + d;
    if (j < 0 || j >= deck.slides.length) return;
    const slides = deck.slides.slice();
    [slides[sel], slides[j]] = [slides[j]!, slides[sel]!];
    change({ slides });
    setSel(j);
  };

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

  const layoutButtons = (
    <div className="flex flex-wrap gap-1">
      {SLIDE_LAYOUTS.filter((l) => l !== 'quiz' && l !== 'activity').map((l) => (
        <button key={l} className="btn-ghost text-xs" onClick={() => insert(blankSlide(l))}><Plus className="h-3 w-3" /> {SLIDE_LAYOUT_LABELS[l]}</button>
      ))}
    </div>
  );
  const activityButtons = (
    <div className="flex flex-wrap gap-1">
      {QUICK_ACTIVITIES.map((t) => (
        <button key={t} className="btn-ghost text-xs" onClick={() => insert({ ...activitySlide(blankItem(t), ITEM_LABELS[t].replace(/ \(.*\)$/, '')), notes: '' })}>
          <Smartphone className="h-3 w-3" /> {ITEM_LABELS[t].replace(/ \(.*\)$/, '')}
        </button>
      ))}
      <button className="btn-ghost text-xs" onClick={() => setQuizPick(true)}><ListChecks className="h-3 w-3" /> Câu hỏi từ ngân hàng</button>
      <button className="btn-accent text-xs" onClick={() => setAiOpen(true)}><Sparkles className="h-3 w-3" /> AI tạo câu hỏi từ slide</button>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-2">
        <button className="btn-ghost" onClick={() => (!dirty || window.confirm('Bỏ các thay đổi chưa lưu?')) && onClose()} aria-label="Đóng trình soạn"><X className="h-4 w-4" /></button>
        <label className="min-w-64 flex-1"><span className="label">Tên bài trình chiếu</span><input className="input" value={deck.title} onChange={(e) => change({ title: e.target.value })} /></label>
        <label><span className="label">Môn</span><select className="input" value={deck.subject} onChange={(e) => change({ subject: e.target.value })}>{['', ...SUBJECTS].map((s) => <option key={s} value={s}>{s || '—'}</option>)}</select></label>
        <label><span className="label">Lớp</span><select className="input" value={deck.grade ?? ''} onChange={(e) => change({ grade: e.target.value ? Number(e.target.value) : null })}><option value="">—</option>{Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <label><span className="label">Giao diện</span><select className="input" value={deck.theme} onChange={(e) => change({ theme: e.target.value as Deck['theme'] })}>{SLIDE_THEMES.map((t) => <option key={t} value={t}>{t === 'light' ? 'Sáng (trắng – xanh navy – vàng)' : 'Tối (xanh navy – vàng)'}</option>)}</select></label>
        <button className="btn-primary" onClick={save} disabled={!!busy}>{busy === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} Lưu{dirty ? ' *' : ''}</button>
        <button className="btn-accent" onClick={() => setPresenting(sel)} title="Trình chiếu toàn màn hình; bấm “Mở lớp” trên thanh công cụ để học sinh quét QR"><Play className="h-4 w-4" /> Trình chiếu + lớp học</button>
        <button className="btn-ghost" onClick={() => void exportAs('pptx')} disabled={!!busy}>{busy === 'pptx' ? <Spinner /> : <Presentation className="h-4 w-4" />} Xuất PowerPoint</button>
        <button className="btn-ghost" onClick={() => void exportAs('pdf')} disabled={!!busy}>{busy === 'pdf' ? <Spinner /> : <FileDown className="h-4 w-4" />} Xuất PDF</button>
      </div>
      {msg && (
        <Alert kind={msg.kind}>
          {msg.text} {msg.path && <button className="underline" onClick={() => void edu().exports.open(msg.path!)}>Mở tệp</button>}
        </Alert>
      )}

      <div className="grid gap-3 lg:grid-cols-[11rem_minmax(0,1fr)_21rem]">
        <aside className="card max-h-[calc(100vh-14rem)] space-y-2 overflow-y-auto p-2" aria-label="Danh sách slide">
          {deck.slides.map((s, i) => (
            <button key={s.id} onClick={() => setSel(i)} aria-label={`Slide ${i + 1}`} aria-current={i === sel}
              className={`block w-full rounded-lg border-2 p-1 text-left ${i === sel ? 'border-gold-500' : 'border-transparent hover:border-slate-300 dark:hover:border-navy-700'}`}>
              <div className="mb-0.5 flex items-center gap-1 text-xs text-slate-500">{i + 1}. {s.layout === 'activity' && s.activity ? ITEM_LABELS[s.activity.type].replace(/ \(.*\)$/, '') : SLIDE_LAYOUT_LABELS[s.layout]}{isInteractiveSlide(s) && <Smartphone className="ml-auto h-3 w-3 text-gold-600" aria-label="Học sinh trả lời trên điện thoại" />}</div>
              <SlideView slide={s} theme={deck.theme} width={160} className="rounded border border-slate-200 dark:border-navy-800" />
            </button>
          ))}
        </aside>

        <section className="min-w-0 space-y-3">
          <div ref={previewRef} className="w-full">
            <SlideView slide={slide} theme={deck.theme} width={previewW} number={sel + 1} total={deck.slides.length} className="rounded-lg border border-slate-200 shadow dark:border-navy-800" />
          </div>
          <div className="card space-y-3">
            <div>
              <div className="mb-1 text-sm font-semibold">Thêm hoạt động tương tác (học sinh trả lời trên điện thoại)</div>
              {activityButtons}
            </div>
            <div>
              <div className="mb-1 text-sm font-semibold">Thêm slide nội dung</div>
              {layoutButtons}
            </div>
          </div>
        </section>

        <section className="card min-w-0 space-y-3" aria-label="Nội dung slide">
          <div className="flex items-center gap-1">
            <b className="mr-auto">Slide {sel + 1}/{deck.slides.length}</b>
            <button className="btn-ghost" aria-label="Lên" onClick={() => move(-1)} disabled={sel === 0}><ArrowUp className="h-4 w-4" /></button>
            <button className="btn-ghost" aria-label="Xuống" onClick={() => move(1)} disabled={sel === deck.slides.length - 1}><ArrowDown className="h-4 w-4" /></button>
            <button className="btn-ghost" aria-label="Nhân bản slide" onClick={() => insert({ ...slide, id: newSlideId() })}><Copy className="h-4 w-4" /></button>
            <button className="btn-ghost" aria-label="Xóa slide" disabled={deck.slides.length <= 1} onClick={() => {
              change({ slides: deck.slides.filter((_, i) => i !== sel) });
              setSel(Math.max(0, sel - 1));
            }}><Trash2 className="h-4 w-4" /></button>
          </div>
          <label><span className="label">Bố cục</span>
            <select className="input" value={slide.layout} onChange={(e) => {
              const layout = e.target.value as SlideLayout;
              updSlide({
                layout,
                quiz: layout === 'quiz' && !slide.quiz ? { question: '', options: ['', '', '', ''], answerIndex: 0 } : slide.quiz,
                activity: layout === 'activity' && !slide.activity ? blankItem('mcq') : slide.activity,
              });
            }}>{SLIDE_LAYOUTS.map((l) => <option key={l} value={l}>{SLIDE_LAYOUT_LABELS[l]}</option>)}</select></label>
          <label><span className="label">Tiêu đề</span><input className="input" value={slide.title} onChange={(e) => updSlide({ title: e.target.value })} /></label>
          {(slide.layout === 'title' || slide.layout === 'section') && (
            <label><span className="label">Dòng phụ</span><input className="input" value={slide.subtitle} onChange={(e) => updSlide({ subtitle: e.target.value })} /></label>
          )}
          {(slide.layout === 'content' || slide.layout === 'two_column' || slide.layout === 'image') && (
            <label><span className="label">{slide.layout === 'two_column' ? 'Cột trái' : 'Nội dung'}</span>
              <textarea className="input min-h-40 font-mono text-sm" value={slide.body} onChange={(e) => updSlide({ body: e.target.value })}
                placeholder={'Mỗi dòng một đoạn.\n- Dòng bắt đầu bằng "- " là gạch đầu dòng\nCông thức trong dòng: $x^2$\n$$\\frac{a}{b}$$ (dòng riêng: công thức khối)'} /></label>
          )}
          {slide.layout === 'two_column' && (
            <label><span className="label">Cột phải</span><textarea className="input min-h-32 font-mono text-sm" value={slide.body2} onChange={(e) => updSlide({ body2: e.target.value })} /></label>
          )}
          {slide.layout === 'activity' && <ActivityEditor value={slide.activity} onChange={(activity) => updSlide({ activity })} />}
          {slide.layout === 'picture' && (
            <div className="space-y-2">
              <button className="btn-ghost" onClick={() => setImgPick(true)}><ImageIcon className="h-4 w-4" /> {slide.imageId ? 'Đổi ảnh' : 'Chọn ảnh từ thư viện'}</button>
              <label><span className="label">Văn bản của trang (không hiển thị — dùng cho AI tạo câu hỏi)</span>
                <textarea className="input min-h-28 text-sm" value={slide.body} onChange={(e) => updSlide({ body: e.target.value })} /></label>
            </div>
          )}
          {slide.layout === 'image' && (
            <div className="space-y-2">
              <button className="btn-ghost" onClick={() => setImgPick(true)}><ImageIcon className="h-4 w-4" /> {slide.imageId ? 'Đổi ảnh' : 'Chọn ảnh từ thư viện'}</button>
              <label><span className="label">Chú thích ảnh</span><input className="input" value={slide.imageCaption} onChange={(e) => updSlide({ imageCaption: e.target.value })} /></label>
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
              <p className="text-xs text-slate-500">Khi trình chiếu, bấm Space/Enter để hiện đáp án, bấm tiếp để sang slide.</p>
            </div>
          )}
          <label><span className="label">Ghi chú người trình bày</span><textarea className="input min-h-20 text-sm" value={slide.notes} onChange={(e) => updSlide({ notes: e.target.value })} /></label>
        </section>
      </div>

      {imgPick && (
        <LibraryPicker title="Chọn ảnh cho slide" kind="image" onClose={() => setImgPick(false)} onPick={(it) => {
          updSlide({ imageId: it.id, imageCaption: slide.imageCaption || it.title });
          setImgPick(false);
        }} />
      )}
      {quizPick && (
        <Modal title="Thêm slide câu hỏi từ ngân hàng" onClose={() => setQuizPick(false)}>
          <BankBrowser pickedKeys={new Set()} addLabel={(n) => `Thêm ${n} slide câu hỏi`} onAdd={(items) => {
            insert(items.map((it, i) => activitySlide(it.question, `Câu hỏi ${i + 1}`)));
            setQuizPick(false);
          }} />
        </Modal>
      )}
      {aiOpen && <AiSlideQuestions deck={deck} index={sel} onClose={() => setAiOpen(false)} onInsert={(qs) => {
        insert(qs.map((q, i) => activitySlide(q, `Câu hỏi ${i + 1}`)));
        setAiOpen(false);
      }} />}
      {presenting !== null && <ClassPresenter deck={deck} start={presenting} onClose={(i) => {
        setSel(i);
        setPresenting(null);
      }} />}
    </div>
  );
}
