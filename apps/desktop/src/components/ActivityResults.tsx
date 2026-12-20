import { useCallback, useEffect, useMemo, useState } from 'react';
import { EyeOff } from 'lucide-react';
import { isSurvey, revealItem, type LiveAnswer, type LiveItem } from '@edu/ai-engine';
import { api } from '../lib/bridge';
import type { ResponseRow, SessionQuestion } from '../lib/live-types';
import { BarList, type BarItem } from './BarList';
import { MathText } from './MathText';

const LETTERS = 'ABCDEFGH';

/** Bài làm → chữ hiển thị (bảng bài làm, bức tường câu trả lời). */
export function answerText(a: LiveAnswer): string {
  switch (a.type) {
    case 'mcq':
    case 'poll': return LETTERS[a.choice] ?? '?';
    case 'true_false': return a.values.map((v, i) => `${'abcdef'[i]}:${v === null ? '–' : v ? 'Đ' : 'S'}`).join(' ');
    case 'short_answer':
    case 'essay':
    case 'open_text': return a.text;
    case 'word_cloud': return a.words.join(' · ');
    case 'fill_blank': return a.blanks.map((b, i) => `(${i + 1}) ${b}`).join('; ');
    case 'matching': return a.map.map((v, i) => `${i + 1}–${v === null ? '?' : LETTERS[v]}`).join(' ');
  }
}

/** Phân bố lựa chọn (trắc nghiệm, bình chọn, đúng/sai) thành các thanh; null nếu dạng khác. */
export function distributionItems(q: SessionQuestion, reveal: boolean): BarItem[] | null {
  const qq = q.question;
  const dist = q.stats.distribution;
  if (!dist) return null;
  const total = Math.max(1, q.stats.answered);
  const pct = (n: number) => `${n} · ${Math.round((n / total) * 100)}%`;
  if (qq.type === 'mcq')
    return dist.map((n, i) => ({ label: `${LETTERS[i]}${reveal && i === qq.answerIndex ? ' ✓' : ''}`, value: n, display: pct(n), highlight: reveal && i === qq.answerIndex, hint: qq.options[i] }));
  if (qq.type === 'poll') return dist.map((n, i) => ({ label: LETTERS[i]!, value: n, display: pct(n), hint: qq.options[i] }));
  if (qq.type === 'true_false')
    return dist.map((n, i) => ({ label: `${'abcdef'[i]}) chọn Đúng${reveal ? ` — đáp án ${qq.statements[i]!.correct ? 'Đúng' : 'Sai'}` : ''}`, value: n, display: pct(n) }));
  return null;
}

// Bảng màu phân loại (đủ tương phản trên nền trắng); màu chỉ để dễ nhìn, cỡ chữ mới mang ý nghĩa số lần.
const CLOUD_COLORS = ['#1A4178', '#B7791F', '#0F766E', '#9D174D', '#4338CA', '#166534', '#B45309', '#334155'];

/** Đám mây từ: cỡ chữ theo số học sinh gửi từ đó (căn bậc hai để từ hiếm vẫn đọc được). */
export function WordCloud({ words, size = 'md' }: { words: { word: string; count: number }[]; size?: 'md' | 'lg' }) {
  const max = Math.max(1, ...words.map((w) => w.count));
  // Xếp từ lớn ở giữa: xen kẽ hai phía theo thứ tự giảm dần.
  const arranged = useMemo(() => {
    const out: typeof words = [];
    words.forEach((w, i) => (i % 2 ? out.push(w) : out.unshift(w)));
    return out;
  }, [words]);
  if (!words.length) return <p className="py-6 text-center text-slate-500">Chưa có từ nào.</p>;
  const [lo, hi] = size === 'lg' ? [22, 88] : [14, 44];
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 py-4 leading-tight" role="list" aria-label="Đám mây từ" data-testid="word-cloud">
      {arranged.map((w, i) => (
        <span key={w.word} role="listitem" title={`${w.word}: ${w.count} học sinh`} className="font-bold"
          style={{ fontSize: lo + (hi - lo) * Math.sqrt(w.count / max), color: CLOUD_COLORS[i % CLOUD_COLORS.length] }}>
          {w.word}
          <span className="sr-only"> ({w.count})</span>
        </span>
      ))}
    </div>
  );
}

/** Đáp án đúng ở dạng chữ (đã công bố) — không áp dụng cho khảo sát. */
export function AnswerReveal({ item, rightOrder, size = 'md' }: { item: LiveItem; rightOrder?: number[] | null; size?: 'md' | 'lg' }) {
  if (isSurvey(item)) return null;
  const r = revealItem(item, rightOrder ?? undefined);
  return (
    <div className={`rounded-xl border-2 border-emerald-500 bg-emerald-50 p-3 text-slate-900 ${size === 'lg' ? 'text-2xl' : 'text-sm'}`}>
      <b>Đáp án:</b> <MathText text={r.text} />
      {r.explanation && <div className={`mt-1 ${size === 'lg' ? 'text-xl' : 'text-xs'} text-slate-700`}><b>Giải thích:</b> <MathText text={r.explanation} /></div>}
    </div>
  );
}

/** Bức tường câu trả lời (trả lời mở, trả lời ngắn, tự luận...): giáo viên ẩn được câu không phù hợp. */
export function AnswerWall({ sessionId, q, tick, showNames, size = 'md', onChanged }: {
  sessionId: string; q: SessionQuestion; tick: number; showNames: boolean; size?: 'md' | 'lg'; onChanged?: () => void;
}) {
  const [rows, setRows] = useState<ResponseRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(
    () => api<{ responses: ResponseRow[] }>('GET', `/api/live/sessions/${sessionId}/questions/${q.id}/responses`).then((r) => setRows(r.responses), (e: Error) => setErr(e.message)),
    [sessionId, q.id],
  );
  useEffect(() => {
    void load();
  }, [load, tick]);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!rows) return null;
  if (!rows.length) return <p className="py-6 text-center text-slate-500">Chưa có câu trả lời.</p>;
  return (
    <ul className={`grid gap-3 ${size === 'lg' ? 'grid-cols-3 text-xl' : 'grid-cols-1 text-sm sm:grid-cols-2'}`} aria-label="Câu trả lời của học sinh">
      {rows.map((r) => (
        <li key={r.id} className={`group relative rounded-xl border-2 bg-white p-3 text-slate-900 shadow-sm ${r.isCorrect === true ? 'border-emerald-400' : r.isCorrect === false && q.revealed ? 'border-red-300' : 'border-slate-200'}`}>
          {showNames && <div className={`${size === 'lg' ? 'text-base' : 'text-xs'} font-semibold text-navy-700`}>{r.displayName}</div>}
          <div className="whitespace-pre-wrap break-words"><MathText text={answerText(r.answer)} /></div>
          <button className="absolute right-1 top-1 rounded p-1 text-slate-400 opacity-60 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100" title="Ẩn câu trả lời này" aria-label={`Ẩn câu trả lời của ${r.displayName}`}
            onClick={async () => {
              if (!confirm('Ẩn (xóa) câu trả lời này khỏi kết quả? Học sinh có thể gửi lại nếu hoạt động còn mở.')) return;
              try {
                await api('DELETE', `/api/live/sessions/${sessionId}/responses/${r.id}`);
                await load();
                onChanged?.();
              } catch (e) {
                setErr((e as Error).message);
              }
            }}>
            <EyeOff className="h-4 w-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Kết quả một hoạt động: biểu đồ / đám mây từ / bức tường câu trả lời (+ đáp án khi đã công bố). */
export function ActivityResults({ sessionId, q, participants, tick, size = 'md', showNames = false, revealed, onChanged }: {
  sessionId: string; q: SessionQuestion; participants: number; tick: number; size?: 'md' | 'lg'; showNames?: boolean; revealed: boolean; onChanged?: () => void;
}) {
  const dist = distributionItems(q, revealed);
  const t = q.question.type;
  const lg = size === 'lg';
  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-baseline gap-x-6 gap-y-1 ${lg ? 'text-2xl' : 'text-sm'}`}>
        <span data-testid="answered"><b className="tabular-nums">{q.stats.answered}</b>/{participants} đã trả lời</span>
        {!isSurvey(q.question) && t !== 'essay' && q.stats.answered > 0 && (revealed || !lg) && (
          <span><b className="tabular-nums">{q.stats.correct}</b> đúng ({Math.round((q.stats.correct / q.stats.answered) * 100)}%)</span>
        )}
      </div>
      {dist && (
        <div>
          {(t === 'mcq' || t === 'poll') && (
            <ol className={`mb-2 grid gap-x-6 ${lg ? 'grid-cols-2 text-xl' : 'text-xs text-slate-500'}`}>
              {(q.question as Extract<LiveItem, { type: 'mcq' | 'poll' }>).options.map((o, i) => <li key={i}><b>{LETTERS[i]}.</b> <MathText text={o} /></li>)}
            </ol>
          )}
          <BarList items={dist} max={Math.max(1, q.stats.answered)} ariaLabel="Phân bố câu trả lời" size={size} />
        </div>
      )}
      {t === 'word_cloud' && <WordCloud words={q.stats.words ?? []} size={size} />}
      {!dist && t !== 'word_cloud' && <AnswerWall sessionId={sessionId} q={q} tick={tick} showNames={showNames} size={size} onChanged={onChanged} />}
      {t === 'word_cloud' && q.stats.answered > 0 && (
        <details className={lg ? 'text-lg' : 'text-sm'}>
          <summary className="cursor-pointer text-slate-500">Danh sách từ (ẩn từ không phù hợp)</summary>
          <div className="mt-2"><AnswerWall sessionId={sessionId} q={q} tick={tick} showNames={showNames} onChanged={onChanged} /></div>
        </details>
      )}
      {revealed && <AnswerReveal item={q.question} rightOrder={q.rightOrder} size={size} />}
    </div>
  );
}
