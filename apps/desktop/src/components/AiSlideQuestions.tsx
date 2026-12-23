import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { LEVEL_LABELS, QUESTION_LEVELS, SUBJECTS, TYPE_LABELS, type Question, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import type { Deck, Slide } from '@edu/document-export';
import { api } from '../lib/bridge';
import { QuestionView } from './QuestionView';
import { Alert, Badge, Modal, Spinner } from './ui';

interface Issue { index: number; severity: 'error' | 'warning'; message: string }
interface GenResult { questions: Question[]; issues: Issue[]; verification: string; meta: { provider: string; model: string } }

const AI_TYPES: QuestionType[] = ['mcq', 'true_false', 'short_answer', 'fill_blank'];

/** Chữ của một slide (kể cả chữ trích từ trang PDF) để làm nguồn cho AI. */
export function slideText(s: Slide): string {
  const act = s.activity ? [s.activity.stem] : [];
  const quiz = s.quiz ? [s.quiz.question, ...s.quiz.options] : [];
  const els = (s.elements ?? []).map((e) => e.text);
  return [s.title, s.subtitle, s.body, s.body2, s.imageCaption, ...quiz, ...act, ...els].map((x) => x.trim()).filter(Boolean).join('\n');
}

/**
 * AI tạo câu hỏi tương tác từ nội dung slide (kiểu ClassPoint AI): chỉ dựa trên chữ của slide/bài trình chiếu,
 * kết quả đi qua kiểm tra nhất quán tất định (và kiểm tra chéo bằng AI nếu bật); câu lỗi không được chèn.
 * Cần cấu hình AI (API key của giáo viên hoặc của trường) — không giả lập kết quả khi chưa có.
 */
export function AiSlideQuestions({ deck, index, onInsert, onClose }: { deck: Deck; index: number; onInsert: (qs: Question[]) => void; onClose: () => void }) {
  const [scope, setScope] = useState<'slide' | 'deck'>('slide');
  const [subject, setSubject] = useState(deck.subject || SUBJECTS[0]!);
  const [grade, setGrade] = useState(deck.grade ?? 10);
  const [type, setType] = useState<QuestionType>('mcq');
  const [level, setLevel] = useState<QuestionLevel>('thong_hieu');
  const [count, setCount] = useState(3);
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<GenResult | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const source = useMemo(
    () =>
      scope === 'slide'
        ? slideText(deck.slides[index]!)
        : deck.slides.map((s, i) => `Slide ${i + 1}:\n${slideText(s)}`).join('\n\n').slice(0, 60_000),
    [scope, deck, index],
  );
  const bad = new Set(res?.issues.filter((i) => i.severity === 'error').map((i) => i.index) ?? []);

  const generate = async () => {
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      const r = await api<GenResult>('POST', '/api/ai/questions', {
        subject,
        grade,
        topic: (deck.title.trim() || 'Bài học').padEnd(2, '.').slice(0, 300),
        distribution: [{ type, level, count }],
        requirements: [
          'Câu hỏi dùng ngay trong giờ học để kiểm tra nhanh mức hiểu bài: ngắn gọn, đọc được trên điện thoại.',
          'Chỉ dựa trên kiến thức có trong nội dung slide được cung cấp; không thêm kiến thức ngoài slide.',
          extra.trim(),
        ].filter(Boolean).join('\n'),
        sourceText: source,
        verify: true,
      });
      setRes(r);
      const errs = new Set(r.issues.filter((i) => i.severity === 'error').map((i) => i.index));
      setPicked(new Set(r.questions.map((_, i) => i).filter((i) => !errs.has(i))));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="AI tạo câu hỏi từ nội dung slide" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="radio" checked={scope === 'slide'} onChange={() => setScope('slide')} /> Slide {index + 1}</label>
          <label className="flex items-center gap-1"><input type="radio" checked={scope === 'deck'} onChange={() => setScope('deck')} /> Cả bài trình chiếu ({deck.slides.length} slide)</label>
        </div>
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer">Nội dung gửi cho AI ({source.length.toLocaleString('vi-VN')} ký tự)</summary>
          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 dark:bg-navy-950">{source || '(trống)'}</pre>
        </details>
        {source.length < 30 && (
          <Alert kind="warn">Slide này gần như không có chữ (ví dụ trang PDF dạng ảnh scan). Hãy chọn “Cả bài trình chiếu” hoặc nhập nội dung vào ô “Văn bản của trang”.</Alert>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <select className="input sm:col-span-2" aria-label="Môn học" value={subject} onChange={(e) => setSubject(e.target.value)}>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="input" aria-label="Lớp" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
          <select className="input" aria-label="Dạng câu hỏi" value={type} onChange={(e) => setType(e.target.value as QuestionType)}>{AI_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
          <select className="input" aria-label="Mức độ" value={level} onChange={(e) => setLevel(e.target.value as QuestionLevel)}>{QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">Số câu
            <input className="input w-20" type="number" min={1} max={10} value={count} onChange={(e) => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} /></label>
          <input className="input min-w-48 flex-1" placeholder="Yêu cầu thêm (không bắt buộc)" value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={500} />
          <button className="btn-primary" disabled={busy || source.length < 10} onClick={() => void generate()}>{busy ? <Spinner /> : <Sparkles className="h-4 w-4" />} Tạo câu hỏi</button>
        </div>
        {err && <Alert kind="error">{err}</Alert>}
        {res && (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">{res.meta.provider} · {res.meta.model}. {res.verification}</p>
            <ul className="max-h-96 space-y-2 overflow-y-auto">
              {res.questions.map((q, i) => (
                <li key={i} className={`rounded-lg border p-2 ${bad.has(i) ? 'border-red-300 bg-red-50/50' : 'border-slate-200 dark:border-navy-800'}`}>
                  <label className="flex gap-2">
                    <input type="checkbox" disabled={bad.has(i)} checked={picked.has(i)} onChange={(e) => {
                      const n = new Set(picked);
                      if (e.target.checked) n.add(i);
                      else n.delete(i);
                      setPicked(n);
                    }} />
                    <div className="min-w-0 flex-1"><QuestionView q={q} /></div>
                  </label>
                  {res.issues.filter((x) => x.index === i).map((x, k) => (
                    <div key={k} className="mt-1"><Badge tone={x.severity === 'error' ? 'red' : 'amber'}>{x.severity === 'error' ? 'Lỗi' : 'Lưu ý'}</Badge> <span className="text-xs">{x.message}</span></div>
                  ))}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">Giáo viên kiểm tra lại nội dung và đáp án trước khi dùng. Câu bị đánh dấu lỗi không thể chèn.</p>
            <button className="btn-accent" disabled={!picked.size} onClick={() => onInsert([...picked].sort((a, b) => a - b).map((i) => res.questions[i]!))}>
              Chèn {picked.size} slide câu hỏi sau slide {index + 1}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
