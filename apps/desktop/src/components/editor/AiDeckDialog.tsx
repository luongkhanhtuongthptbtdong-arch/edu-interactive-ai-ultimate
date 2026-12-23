import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { DECK_ACTIVITY_TYPES, ITEM_LABELS, SUBJECTS, type AiDeck, type DeckActivityType } from '@edu/ai-engine';
import { deckFromAi, type Deck } from '@edu/document-export';
import { api, edu, local } from '../../lib/bridge';
import { AiErrorBox, useAiStatus } from '../../pages/AiSettingsPage';
import { Alert, Badge, Modal, Spinner } from '../ui';

interface DeckIssue { slide: number; severity: 'error' | 'warning'; message: string }
interface GenResult { deck: AiDeck; issues: DeckIssue[]; verification: 'done' | 'skipped' | 'failed'; meta: { provider: string; model: string } }

const label = (t: DeckActivityType) => ITEM_LABELS[t].replace(/ \(.*\)$/, '');
/** Mẫu trình tự hoạt động hay dùng (giáo viên sửa được). */
const PRESETS: { name: string; acts: DeckActivityType[] }[] = [
  { name: 'Khởi động – kiểm tra – củng cố', acts: ['word_cloud', 'mcq', 'true_false', 'mcq', 'poll'] },
  { name: 'Luyện tập nhiều', acts: ['mcq', 'mcq', 'short_answer', 'true_false', 'mcq', 'fill_blank'] },
  { name: 'Thảo luận', acts: ['word_cloud', 'open_text', 'poll', 'mcq'] },
];

/**
 * AI soạn cả bài trình chiếu tương tác (kiểu ClassPoint AI): slide nội dung xen kẽ hoạt động học sinh trả lời bằng điện thoại.
 * Có thể dựa vào giáo án đã lưu. Đáp án được kiểm tra; slide có lỗi đáp án được đánh dấu để giáo viên sửa trước khi dạy.
 */
export function AiDeckDialog({ initial, onCreate, onClose }: {
  initial?: { subject?: string; grade?: number | null; topic?: string };
  onCreate: (deck: Deck, notice: { kind: 'success' | 'warn'; text: string }) => void;
  onClose: () => void;
}) {
  const { status } = useAiStatus();
  const [subject, setSubject] = useState(initial?.subject || 'Toán');
  const [grade, setGrade] = useState(initial?.grade ?? 10);
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const [textbook, setTextbook] = useState('');
  const [slideCount, setSlideCount] = useState(12);
  const [acts, setActs] = useState<DeckActivityType[]>(PRESETS[0]!.acts);
  const [requirements, setRequirements] = useState('');
  const [lessons, setLessons] = useState<{ id: string; title: string; subject: string; grade: number; topic: string }[]>([]);
  const [lessonId, setLessonId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void local(edu().lessons.list()).then(setLessons).catch(() => setLessons([]));
  }, []);

  const pickLesson = (id: string) => {
    setLessonId(id);
    const l = lessons.find((x) => x.id === id);
    if (l) {
      setSubject(l.subject);
      setGrade(l.grade);
      setTopic(l.topic || l.title);
    }
  };

  const generate = async () => {
    setBusy(true);
    setErr(null);
    try {
      const sourceText = lessonId ? JSON.stringify((await local(edu().lessons.get(lessonId)))?.content ?? '').slice(0, 60_000) : undefined;
      const r = await api<GenResult>('POST', '/api/ai/deck', {
        subject, grade, topic, slideCount, activities: acts, textbook: textbook || undefined, requirements: requirements || undefined, sourceText, verify: true,
      });
      const deck = deckFromAi(r.deck, { subject, grade });
      // Đánh dấu slide có vấn đề ngay trong ghi chú người trình bày để giáo viên thấy khi sửa.
      for (const is of r.issues) {
        const sl = is.slide > 0 ? deck.slides[is.slide - 1] : undefined;
        if (sl) sl.notes = `⚠ CẦN KIỂM TRA: ${is.message}${sl.notes ? `\n${sl.notes}` : ''}`;
      }
      const errors = r.issues.filter((i) => i.severity === 'error');
      const parts = [
        `AI (${r.meta.provider}/${r.meta.model}) đã soạn ${deck.slides.length} slide, ${deck.slides.filter((s) => s.layout === 'activity').length} hoạt động tương tác.`,
        r.verification === 'done' ? 'Đáp án đã được AI giải lại độc lập để đối chiếu.' : r.verification === 'failed' ? 'Bước kiểm chứng đáp án bằng AI bị lỗi — hãy tự kiểm tra đáp án.' : '',
        errors.length
          ? `Có ${errors.length} câu nghi sai đáp án (slide ${[...new Set(errors.map((e) => e.slide))].join(', ')}): xem ghi chú "⚠ CẦN KIỂM TRA" và sửa trước khi dạy.`
          : r.issues.length
            ? `Có ${r.issues.length} lưu ý nhỏ trong ghi chú slide.`
            : '',
        'Hãy đọc lại toàn bộ nội dung trước khi dùng.',
      ];
      onCreate(deck, { kind: errors.length || r.verification !== 'done' ? 'warn' : 'success', text: parts.filter(Boolean).join(' ') });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="AI soạn bài trình chiếu tương tác" onClose={() => !busy && onClose()}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-500">AI soạn slide nội dung và chèn sẵn hoạt động để học sinh quét QR trả lời trên điện thoại (đám mây từ, trắc nghiệm, đúng/sai, bình chọn…). Bài tạo ra mở ngay trong màn hình thiết kế để thầy/cô sửa.</p>
        {status && !status.ready && <AiErrorBox kind="warn" message={status.message ?? 'AI chưa sẵn sàng.'} />}
        {lessons.length > 0 && (
          <label className="block"><span className="label">Dựa trên giáo án đã lưu (không bắt buộc)</span>
            <select className="input" value={lessonId} onChange={(e) => pickLesson(e.target.value)}>
              <option value="">— Không dùng giáo án —</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.subject} {l.grade})</option>)}
            </select></label>
        )}
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <label><span className="label">Môn học</span><select className="input" value={subject} onChange={(e) => setSubject(e.target.value)}>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label><span className="label">Lớp</span><select className="input" value={grade ?? 10} onChange={(e) => setGrade(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        </div>
        <label className="block"><span className="label">Bài / chủ đề</span><input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="VD: Hàm số bậc hai" /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="label">Bộ sách (không bắt buộc)</span><input className="input" value={textbook} onChange={(e) => setTextbook(e.target.value)} placeholder="Kết nối tri thức…" /></label>
          <label><span className="label">Số slide</span><input className="input" type="number" min={4} max={30} value={slideCount} onChange={(e) => setSlideCount(Math.max(4, Math.min(30, Number(e.target.value) || 12)))} /></label>
        </div>
        <div>
          <div className="label">Hoạt động tương tác (theo thứ tự trong bài)</div>
          <div className="mb-1 flex flex-wrap gap-1">
            {PRESETS.map((p) => <button key={p.name} type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setActs(p.acts)}>{p.name}</button>)}
          </div>
          <div className="flex flex-wrap gap-1" aria-label="Hoạt động đã chọn">
            {acts.map((t, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2 py-0.5 text-xs text-navy-900">
                {i + 1}. {label(t)}
                <button type="button" aria-label={`Bỏ hoạt động ${i + 1}`} className="font-bold" onClick={() => setActs(acts.filter((_, j) => j !== i))}>×</button>
              </span>
            ))}
            {acts.length === 0 && <span className="text-xs text-slate-500">Không có hoạt động.</span>}
          </div>
          <select className="input mt-1" aria-label="Thêm hoạt động" value="" onChange={(e) => e.target.value && acts.length < 12 && setActs([...acts, e.target.value as DeckActivityType])}>
            <option value="">+ Thêm hoạt động…</option>
            {DECK_ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </select>
        </div>
        <label className="block"><span className="label">Yêu cầu thêm</span><textarea className="input h-16" value={requirements} onChange={(e) => setRequirements(e.target.value)} placeholder="VD: có ví dụ thực tế cầu Rồng, ngôn ngữ dễ hiểu cho lớp đại trà…" /></label>
        {err && <AiErrorBox message={err} />}
        <div className="flex items-center gap-2">
          <button className="btn-accent" disabled={busy || !status?.ready || topic.trim().length < 2} onClick={() => void generate()}>
            {busy ? <Spinner /> : <Sparkles className="h-4 w-4" />} {busy ? 'AI đang soạn (1–2 phút)…' : 'Soạn bằng AI'}
          </button>
          <Badge tone="navy">Đáp án được kiểm tra tự động</Badge>
        </div>
        <Alert kind="info">AI có thể sai. Thầy/cô cần đọc lại nội dung và đáp án trước khi dạy; slide có nghi vấn được ghi "⚠ CẦN KIỂM TRA" trong ghi chú.</Alert>
      </div>
    </Modal>
  );
}
