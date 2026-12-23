import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FilePlus2, FileUp, Play, Plus, QrCode, Sparkles, Trash2 } from 'lucide-react';
import { blankSlide, type Deck } from '@edu/document-export';
import { edu, local } from '../lib/bridge';
import { Alert, Modal, PageHeader, Spinner } from '../components/ui';
import { DeckEditor } from '../components/editor/DeckEditor';
import { presentationToSlides } from '../lib/pdf-import';
import { fmtDate } from '../lib/format';

type Editing = { id: string | null; deck: Deck; notice?: { kind: 'success' | 'warn'; text: string }; openAi?: boolean; present?: 'qr' };
const newDeck = (): Deck => ({ title: 'Bài trình chiếu mới', subject: 'Toán', grade: 10, theme: 'light', slides: [{ ...blankSlide('title'), title: '', subtitle: '' }] });

type DeckRow = { id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string };

export function SlidesPage() {
  const [rows, setRows] = useState<DeckRow[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [params, setParams] = useSearchParams();
  const [lessonPick, setLessonPick] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ done: number; total: number } | null>(null);

  const refresh = useCallback(() => local(edu().decks.list()).then(setRows).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const open = async (id: string, present?: 'qr') => {
    try {
      const r = await local(edu().decks.get(id));
      setEditing({ id: r.id, deck: r.deck, present });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const create = (openAi = false) => setEditing({ id: null, deck: newDeck(), openAi });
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

  // Lối tắt từ Trang chủ: ?new=ai | ?new=blank | ?new=import
  const handled = useRef(false);
  useEffect(() => {
    const n = params.get('new');
    const teach = params.get('teach');
    if ((!n && !teach) || handled.current) return;
    if (teach) {
      handled.current = true;
      setParams({}, { replace: true });
      void open(teach, 'qr');
      return;
    }
    handled.current = true;
    setParams({}, { replace: true });
    if (n === 'ai') create(true);
    else if (n === 'blank') create();
    else if (n === 'import') void fromFile();
  }, [params]);

  if (editing)
    return (
      <DeckEditor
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
            <button className="btn-accent" onClick={() => create(true)}><Sparkles className="h-4 w-4" /> AI soạn bài trình chiếu</button>
            <button className="btn-primary" onClick={() => create()}><Plus className="h-4 w-4" /> Bài trình chiếu mới</button>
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
                  <td className="whitespace-nowrap text-right">
                    <button className="btn-accent mr-1 px-2 py-1 text-xs" title="Mở bài, mở lớp và hiện mã QR để học sinh quét vào" onClick={() => void open(r.id, 'qr')}><QrCode className="h-4 w-4" /> Dạy – QR</button>
                    <button className="btn-ghost mr-1 px-2 py-1 text-xs" onClick={() => void open(r.id)}><Play className="h-4 w-4" /> Mở</button>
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
