import { LEVEL_LABELS, TYPE_LABELS, type Question } from '@edu/ai-engine';
import { MathText } from './MathText';
import { Badge } from './ui';

export function QuestionView({ q, showAnswer = true }: { q: Question; showAnswer?: boolean }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-1"><Badge tone="navy">{TYPE_LABELS[q.type]}</Badge><Badge tone="gold">{LEVEL_LABELS[q.level]}</Badge>{q.points !== undefined && <Badge>{q.points} điểm</Badge>}</div>
      <div className="font-medium"><MathText text={q.stem} /></div>
      {q.type === 'mcq' && (
        <ol className="grid gap-1 sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i} className={`rounded px-2 py-1 ${showAnswer && i === q.answerIndex ? 'bg-emerald-100 font-semibold dark:bg-emerald-900/40' : ''}`}>
              {String.fromCharCode(65 + i)}. <MathText text={o} />
            </li>
          ))}
        </ol>
      )}
      {q.type === 'true_false' && (
        <ol className="space-y-1">{q.statements.map((s, i) => <li key={i}>{String.fromCharCode(97 + i)}) <MathText text={s.text} /> {showAnswer && <Badge tone={s.correct ? 'green' : 'red'}>{s.correct ? 'Đúng' : 'Sai'}</Badge>}</li>)}</ol>
      )}
      {q.type === 'matching' && (
        <table className="table"><tbody>{q.pairs.map((p, i) => <tr key={i}><td><MathText text={p.left} /></td><td>{showAnswer ? '→' : ''}</td><td>{showAnswer && <MathText text={p.right} />}</td></tr>)}</tbody></table>
      )}
      {showAnswer && q.type === 'short_answer' && <div>Đáp án: <b><MathText text={q.answer} /></b></div>}
      {showAnswer && q.type === 'fill_blank' && <div>Đáp án: {q.answers.map((a, i) => <b key={i} className="mr-2">({i + 1}) <MathText text={a} /></b>)}</div>}
      {showAnswer && q.type === 'essay' && (
        <div>
          <div className="font-semibold">Thang điểm:</div>
          <ul className="list-disc pl-5">{q.rubric.map((r, i) => <li key={i}><MathText text={r.criterion} /> — {r.points}đ</li>)}</ul>
          <div className="mt-1 font-semibold">Bài giải mẫu:</div><MathText text={q.sampleAnswer} />
        </div>
      )}
      {showAnswer && q.explanation && <div className="rounded bg-slate-50 p-2 text-slate-600 dark:bg-navy-950 dark:text-slate-300"><b>Lời giải: </b><MathText text={q.explanation} /></div>}
    </div>
  );
}
