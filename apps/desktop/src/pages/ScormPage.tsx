import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, FolderOpen, Package, Trash2 } from 'lucide-react';
import { LEVEL_LABELS, TYPE_LABELS, type Question, type QuestionType } from '@edu/ai-engine';
import { edu, local } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { BankBrowser } from '../components/BankBrowser';
import { MathText } from '../components/MathText';
import { fmtDate } from '../lib/format';

/** Dạng câu chấm tự động được (tự luận cần người chấm nên không đưa vào gói SCORM). */
const SCORM_TYPES: readonly QuestionType[] = ['mcq', 'true_false', 'short_answer', 'fill_blank', 'matching'];

interface DeckRow { id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string }
interface Picked { id: string; question: Question; points: number }
type Result = { path: string; warnings: string[]; slideCount: number; questionCount: number; size: number };

const kb = (n: number) => `${Math.round(n / 1024).toLocaleString('vi-VN')} KB`;

export function ScormPage() {
  const [decks, setDecks] = useState<DeckRow[] | null>(null);
  const [deckId, setDeckId] = useState('');
  const [version, setVersion] = useState<'1.2' | '2004'>('1.2');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quizTitle, setQuizTitle] = useState('Bài kiểm tra');
  const [passPercent, setPassPercent] = useState(50);
  const [showAnswers, setShowAnswers] = useState(true);
  const [allowRetry, setAllowRetry] = useState(true);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    local(edu().decks.list()).then(setDecks, (e: Error) => setError(e.message));
  }, []);
  // Mặc định tiêu đề gói = tiêu đề bài trình chiếu.
  useEffect(() => {
    const d = decks?.find((x) => x.id === deckId);
    if (d && !title) setTitle(d.title);
  }, [deckId, decks, title]);

  const totalPoints = picked.reduce((s, p) => s + p.points, 0);
  const canBuild = title.trim().length > 0 && (deckId !== '' || picked.length > 0) && (picked.length === 0 || totalPoints > 0);

  const move = (i: number, d: -1 | 1) =>
    setPicked((ps) => {
      const j = i + d;
      if (j < 0 || j >= ps.length) return ps;
      const n = [...ps];
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });

  const build = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const r = await local(
        edu().scorm.build({
          version, title: title.trim(), description: description.trim(), deckId: deckId || null, questionIds: picked.map((p) => p.id),
          quizTitle: quizTitle.trim() || 'Bài kiểm tra', passPercent, showAnswers, allowRetry,
          points: Object.fromEntries(picked.map((p) => [p.id, p.points])),
        }),
      );
      if (r) setResult(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Xuất bài giảng eLearning (SCORM)"
        subtitle="Đóng gói bài trình chiếu + bài kiểm tra tự chấm thành gói SCORM 1.2 hoặc SCORM 2004 (3rd Edition) để tải lên LMS như Moodle. Gói chạy không cần mạng, công thức hiển thị bằng KaTeX."
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="card space-y-3" aria-label="Thông tin gói">
            <h3 className="font-semibold">1. Thông tin gói</h3>
            <label className="label" htmlFor="sc-title">Tiêu đề bài học (hiện trong LMS)</label>
            <input id="sc-title" className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            <label className="label" htmlFor="sc-desc">Mô tả (tùy chọn)</label>
            <input id="sc-desc" className="input" value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
            <fieldset>
              <legend className="label">Chuẩn SCORM</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="sc-ver" checked={version === '1.2'} onChange={() => setVersion('1.2')} /> SCORM 1.2 (tương thích rộng nhất)</label>
                <label className="flex items-center gap-2"><input type="radio" name="sc-ver" checked={version === '2004'} onChange={() => setVersion('2004')} /> SCORM 2004 3rd Edition</label>
              </div>
            </fieldset>
          </section>

          <section className="card space-y-3" aria-label="Bài trình chiếu">
            <h3 className="font-semibold">2. Bài trình chiếu (tùy chọn)</h3>
            {!decks ? <Spinner /> : (
              <select className="input" aria-label="Chọn bài trình chiếu" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
                <option value="">— Không dùng slide —</option>
                {decks.map((d) => <option key={d.id} value={d.id}>{d.title} · {d.slideCount} slide · {fmtDate(d.updatedAt)}</option>)}
              </select>
            )}
            {decks && decks.length === 0 && <p className="text-sm text-slate-500">Chưa có bài trình chiếu (tạo ở mục Thiết kế bài trình chiếu).</p>}
          </section>

          <section className="card space-y-3" aria-label="Bài kiểm tra">
            <h3 className="font-semibold">3. Bài kiểm tra cuối bài (tùy chọn)</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="sc-qtitle">Tên bài kiểm tra</label>
                <input id="sc-qtitle" className="input" value={quizTitle} maxLength={200} onChange={(e) => setQuizTitle(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="sc-pass">Điểm đạt (% tổng điểm)</label>
                <input id="sc-pass" className="input" type="number" min={0} max={100} value={passPercent} onChange={(e) => setPassPercent(Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))} />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} /> Hiện đáp án + lời giải sau khi nộp</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={allowRetry} onChange={(e) => setAllowRetry(e.target.checked)} /> Cho làm lại</label>
            </div>
            {picked.length === 0 ? <p className="text-sm text-slate-500">Chưa chọn câu nào — chọn từ ngân hàng bên phải. Tự luận không đưa vào gói vì cần người chấm.</p> : (
              <ol className="space-y-2" aria-label="Câu hỏi đã chọn">
                {picked.map((p, i) => (
                  <li key={p.id} className="flex items-start gap-2 rounded border border-slate-200 p-2 text-sm dark:border-navy-800">
                    <b className="w-12 shrink-0">Câu {i + 1}</b>
                    <span className="min-w-0 flex-1"><MathText text={p.question.stem} /> <Badge tone="navy">{TYPE_LABELS[p.question.type]}</Badge> <Badge tone="gold">{LEVEL_LABELS[p.question.level]}</Badge></span>
                    <input className="input w-20" type="number" min={0} max={100} step={0.25} aria-label={`Điểm câu ${i + 1}`} value={p.points}
                      onChange={(e) => setPicked((ps) => ps.map((x, j) => (j === i ? { ...x, points: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } : x)))} />
                    <button className="btn-ghost p-1" aria-label={`Đưa câu ${i + 1} lên`} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
                    <button className="btn-ghost p-1" aria-label={`Đưa câu ${i + 1} xuống`} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
                    <button className="btn-ghost p-1" aria-label={`Bỏ câu ${i + 1}`} onClick={() => setPicked((ps) => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ol>
            )}
            {picked.length > 0 && <p className="text-sm">Tổng: <b>{picked.length}</b> câu, <b>{String(Math.round(totalPoints * 100) / 100).replace('.', ',')}</b> điểm.</p>}
          </section>

          <section className="card space-y-3" aria-label="Đóng gói">
            <Alert kind="warn">
              Gói SCORM tự chấm ngay trên máy học sinh nên đáp án nằm trong mã của gói: phù hợp để luyện tập, ôn tập; không dùng cho bài thi cần giữ bí mật đề.
            </Alert>
            {error && <Alert kind="error">{error}</Alert>}
            <button className="btn-primary" disabled={!canBuild || busy} onClick={build}>
              {busy ? <Spinner /> : <Package className="h-4 w-4" />} Đóng gói SCORM {version === '1.2' ? '1.2' : '2004'}
            </button>
            {result && (
              <Alert kind="success">
                <div>Đã lưu gói SCORM: <b>{result.path}</b> ({kb(result.size)}, {result.slideCount} slide, {result.questionCount} câu hỏi).</div>
                <div className="mt-1">Tải tệp .zip này lên LMS (ví dụ Moodle: Thêm hoạt động → SCORM package). Không cần giải nén.</div>
                {result.warnings.length > 0 && <ul className="mt-1 list-disc pl-5">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
                <button className="btn-ghost mt-2" onClick={() => void edu().exports.reveal(result.path)}><FolderOpen className="h-4 w-4" /> Mở thư mục chứa tệp</button>
              </Alert>
            )}
          </section>
        </div>
        <BankBrowser
          pickedKeys={new Set(picked.map((p) => p.id))}
          types={SCORM_TYPES}
          addLabel={(n) => `Thêm ${n} câu vào bài kiểm tra`}
          onAdd={(items) => setPicked([...picked, ...items.map((it) => ({ id: it.id, question: it.question, points: it.question.points ?? 1 }))])}
        />
      </div>
    </div>
  );
}
