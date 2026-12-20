import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, saved, subscribe, type LiveAnswer, type PlayState, type Saved, type SessionInfo, type SlideInfo, type StudentItem } from './api';
import { MathText } from './MathText';
import { SlideView } from './SlideView';
import type { Slide, SlideTheme } from '@edu/document-export/slides';

const LETTERS = 'ABCDEF';
const fmt = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

export function App() {
  const [joined, setJoined] = useState<Saved | null>(() => saved.get());
  const [notice, setNotice] = useState<string | null>(null);
  const leave = useCallback((msg?: string) => {
    saved.clear();
    setJoined(null);
    setNotice(msg ?? null);
  }, []);
  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col px-3 pb-8 pt-3 sm:px-6">
      <header className="mb-4 flex items-center gap-2 rounded-2xl bg-navy-900 px-4 py-3 text-white">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold-500 text-sm font-black text-navy-950">E</span>
        <span className="font-bold tracking-wide">EDU INTERACTIVE</span>
        <span className="ml-auto text-xs text-navy-100">Lớp học trực tiếp</span>
      </header>
      {joined ? <Play joined={joined} onLeave={leave} /> : <Join notice={notice} onJoined={(s) => { saved.set(s); setJoined(s); setNotice(null); }} />}
    </div>
  );
}

function Join({ notice, onJoined }: { notice: string | null; onJoined: (s: Saved) => void }) {
  const initial = new URLSearchParams(location.search).get('code')?.replace(/\D/g, '').slice(0, 6) ?? '';
  const [code, setCode] = useState(initial);
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [name, setName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(notice);

  const check = useCallback(async (c: string) => {
    setBusy(true);
    setError(null);
    try {
      setInfo(await api.session(c));
    } catch (e) {
      setInfo(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (initial.length === 6) void check(initial);
  }, [initial, check]);

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.join(info?.mode === 'roster' ? { code, studentCode: studentCode.trim() } : { code, name: name.trim() });
      onJoined({ code, token: r.token, displayName: r.displayName });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="card space-y-4">
      <h1 className="text-xl font-bold text-navy-900">Vào lớp học</h1>
      {!info ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
          <label className="label" htmlFor="code">Mã vào lớp (6 chữ số)</label>
          <input
            id="code"
            className="input text-center font-mono text-3xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="______"
          />
          <button className="btn-primary w-full" disabled={busy || code.length !== 6}>Tiếp tục</button>
        </form>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void join(); }}>
          <div className="rounded-xl bg-navy-50 p-3">
            <div className="text-xs text-slate-500">Phiên học · mã {code}</div>
            <div className="text-lg font-semibold text-navy-900">{info.title}</div>
            {info.className && <div className="text-sm text-slate-600">Lớp {info.className}</div>}
          </div>
          {info.mode === 'roster' ? (
            <>
              <label className="label" htmlFor="sc">Mã học sinh (giáo viên đã phát cho em)</label>
              <input id="sc" className="input text-center font-mono text-2xl uppercase tracking-widest" autoComplete="off" autoCapitalize="characters" maxLength={12} value={studentCode} onChange={(e) => setStudentCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </>
          ) : (
            <>
              <label className="label" htmlFor="nm">Họ và tên của em</label>
              <input id="nm" className="input" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={() => { setInfo(null); setError(null); }}>Đổi mã</button>
            <button className="btn-accent flex-1" disabled={busy || (info.mode === 'roster' ? studentCode.length < 4 : !name.trim())}>Vào lớp</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <p className="text-xs text-slate-500">
        Trang này chỉ lưu tên hiển thị và bài làm của em trong phiên học để giáo viên chấm điểm. Dữ liệu được xóa theo chính sách lưu trữ của nhà trường.
      </p>
    </main>
  );
}

function Play({ joined, onLeave }: { joined: Saved; onLeave: (msg?: string) => void }) {
  const [state, setState] = useState<PlayState | null>(null);
  const [conn, setConn] = useState<'live' | 'polling'>('polling');
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      do {
        again.current = false;
        setState(await api.state(joined.token));
        setError(null);
      } while (again.current);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onLeave('Phiên của em không còn hiệu lực (giáo viên đã mời ra hoặc xóa phiên). Hãy vào lại.');
      else setError((e as Error).message);
    } finally {
      inflight.current = false;
    }
  }, [joined.token, onLeave]);

  useEffect(() => {
    void refresh();
    return subscribe(joined.token, () => void refresh(), setConn, () => onLeave('Giáo viên đã mời em ra khỏi phiên học.'));
  }, [joined.token, refresh, onLeave]);

  if (!state) return <main className="card text-center text-slate-500">{error ?? 'Đang tải…'}</main>;
  const q = state.question;
  const slides = state.slides;
  // Có bài trình chiếu: chỉ hiện thẻ câu hỏi khi đang mở nhận bài hoặc giáo viên đang ở đúng slide hoạt động đó.
  const showQ = !!q && (!slides || q.status === 'open' || q.slideIndex === slides.current);
  return (
    <main className="space-y-3">
      <section className="card flex flex-wrap items-center gap-2 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-navy-900">{state.session.title}</div>
          <div className="text-sm text-slate-600">Em: <b data-testid="me">{state.me.displayName}</b></div>
        </div>
        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${conn === 'live' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
          {conn === 'live' ? '● Trực tiếp' : '○ Đang dò lại kết nối'}
        </span>
      </section>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {state.session.status === 'ended' ? (
        <section className="card space-y-2 text-center">
          <h2 className="text-lg font-bold text-navy-900">Phiên học đã kết thúc</h2>
          {state.summary && (
            <>
              <div className="text-4xl font-black text-navy-800" data-testid="summary-score">
                {fmt(state.summary.score)} / {fmt(state.summary.maxScore)}
              </div>
              <div className="text-sm text-slate-600">
                Đã làm {state.summary.answered}/{state.summary.questions} câu
                {state.summary.pendingManual > 0 && ` · ${state.summary.pendingManual} câu tự luận đang chờ giáo viên chấm`}
              </div>
            </>
          )}
          <button className="btn-ghost" onClick={() => onLeave()}>Vào phiên khác</button>
        </section>
      ) : (
        <>
          {showQ && q && <QuestionCard key={q.id + q.status + String(q.revealed)} state={state} token={joined.token} onState={setState} />}
          {slides && <Lesson info={slides} token={joined.token} hideCurrent={showQ && q?.slideIndex === slides.current} />}
          {!showQ && !slides && (
            <section className="card py-10 text-center text-slate-600">
              <div className="mx-auto mb-3 h-10 w-10 animate-pulse rounded-full bg-gold-400" />
              Chờ giáo viên mở câu hỏi…
            </section>
          )}
        </>
      )}
    </main>
  );
}

/**
 * Bài giảng trên điện thoại: mặc định theo slide giáo viên đang chiếu; em có thể xem lại các slide đã chiếu
 * (không xem trước slide chưa chiếu) rồi bấm "Theo slide đang chiếu" để quay về.
 */
function Lesson({ info, token, hideCurrent }: { info: SlideInfo; token: string; hideCurrent: boolean }) {
  const [view, setView] = useState<number | null>(null);
  const [other, setOther] = useState<{ index: number; slide: Slide; theme: SlideTheme } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const idx = view === null ? info.current : view;
  useEffect(() => {
    if (view === null || view === info.current) {
      setOther(null);
      return;
    }
    let alive = true;
    setErr(null);
    api.slide(token, view).then(
      (r) => alive && setOther({ index: r.index, slide: r.slide, theme: r.theme }),
      (e: Error) => alive && setErr(e.message),
    );
    return () => {
      alive = false;
    };
  }, [view, info.current, token]);
  const shown = idx === info.current ? { slide: info.slide, theme: info.theme } : other && other.index === idx ? other : null;
  if (hideCurrent && view === null) return null;
  const go = (i: number) => setView(i === info.current ? null : i);
  return (
    <section className="card space-y-3 p-3" aria-label="Bài giảng">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-semibold text-navy-900">Bài giảng</span>
        <span className="text-slate-500" data-testid="slide-pos">Slide {idx + 1}/{info.total}</span>
        {view !== null && view !== info.current && (
          <button className="ml-auto rounded-full bg-gold-100 px-3 py-1 text-xs font-semibold text-navy-900" onClick={() => setView(null)}>
            Theo slide đang chiếu ({info.current + 1}) →
          </button>
        )}
      </div>
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      {shown ? (
        <button type="button" className="block w-full" aria-label="Phóng to slide" onClick={() => setFull(true)}>
          <SlideView slide={shown.slide} theme={shown.theme} token={token} number={idx + 1} total={info.total} />
        </button>
      ) : (
        <div className="grid aspect-video place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">Đang tải slide…</div>
      )}
      <div className="flex items-center gap-2">
        <button className="btn-ghost flex-1" disabled={idx <= 0} onClick={() => go(idx - 1)} aria-label="Slide trước">← Trước</button>
        <button className="btn-ghost flex-1" disabled={idx >= info.max} onClick={() => go(idx + 1)} aria-label="Slide sau">Sau →</button>
      </div>
      {full && shown && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black p-2" role="dialog" aria-label="Slide toàn màn hình" onClick={() => setFull(false)}>
          <SlideView slide={shown.slide} theme={shown.theme} token={token} number={idx + 1} total={info.total} maxHeight={window.innerHeight - 64} />
          <span className="text-xs text-white/70">Xoay ngang điện thoại để xem rõ hơn · chạm để đóng</span>
        </div>
      )}
    </section>
  );
}

function initialAnswer(c: StudentItem): LiveAnswer {
  switch (c.type) {
    case 'poll': return { type: 'poll', choice: -1 };
    case 'word_cloud': return { type: 'word_cloud', words: Array.from({ length: c.maxWords }, () => '') };
    case 'open_text': return { type: 'open_text', text: '' };
    case 'mcq': return { type: 'mcq', choice: -1 };
    case 'true_false': return { type: 'true_false', values: c.statements.map(() => null) };
    case 'short_answer': return { type: 'short_answer', text: '' };
    case 'essay': return { type: 'essay', text: '' };
    case 'fill_blank': return { type: 'fill_blank', blanks: Array.from({ length: c.blanks }, () => '') };
    case 'matching': return { type: 'matching', map: c.left.map(() => null) };
  }
}

function complete(a: LiveAnswer): boolean {
  switch (a.type) {
    case 'mcq':
    case 'poll': return a.choice >= 0;
    case 'word_cloud': return a.words.some((w) => w.trim());
    case 'open_text': return a.text.trim().length > 0;
    case 'true_false': return a.values.some((v) => v !== null);
    case 'short_answer':
    case 'essay': return a.text.trim().length > 0;
    case 'fill_blank': return a.blanks.some((b) => b.trim());
    case 'matching': return a.map.some((v) => v !== null);
  }
}

function QuestionCard({ state, token, onState }: { state: PlayState; token: string; onState: (s: PlayState) => void }) {
  const q = state.question!;
  const c = q.content;
  const survey = q.kind === 'survey';
  const [ans, setAns] = useState<LiveAnswer>(() => {
    const init = initialAnswer(c);
    const mine = q.myAnswer;
    // Đám mây từ: giữ đủ số ô nhập theo số từ cho phép.
    if (mine?.type === 'word_cloud' && init.type === 'word_cloud') return { type: 'word_cloud', words: init.words.map((_, i) => mine.words[i] ?? '') };
    return mine ?? init;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(!!q.myAnswer);
  const locked = q.status !== 'open';
  const set = (a: LiveAnswer) => {
    setAns(a);
    setSavedOk(false);
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const send: LiveAnswer = ans.type === 'word_cloud' ? { type: 'word_cloud', words: ans.words.map((w) => w.trim()).filter(Boolean) } : ans;
      onState(await api.answer(token, q.id, send));
      setSavedOk(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-4" aria-label={`Câu ${q.seq}`}>
      <div className="flex items-center gap-2 text-sm">
        <span className="rounded-lg bg-navy-800 px-2 py-0.5 font-bold text-white">{survey ? 'Hoạt động' : 'Câu'} {q.seq}/{state.total}</span>
        <span className="text-slate-500">{survey ? 'Không tính điểm' : `${fmt(q.points)} điểm`}</span>
        <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${locked ? 'bg-slate-200 text-slate-700' : 'bg-emerald-100 text-emerald-800'}`}>
          {q.revealed ? 'Đã công bố đáp án' : locked ? 'Đã đóng' : 'Đang mở'}
        </span>
      </div>
      <div className="text-lg leading-relaxed"><MathText text={c.stem} /></div>

      {c.type === 'poll' && ans.type === 'poll' && (
        <div className="grid gap-2">
          {c.options.map((o, i) => (
            <button
              key={i}
              type="button"
              disabled={locked}
              aria-pressed={ans.choice === i}
              onClick={() => set({ type: 'poll', choice: i })}
              className={`flex min-h-12 items-start gap-3 rounded-xl border-2 p-3 text-left transition ${ans.choice === i ? 'border-navy-700 bg-navy-50' : 'border-slate-200 bg-white hover:border-navy-600/40'}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${ans.choice === i ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-700'}`}>{LETTERS[i]}</span>
              <MathText text={o} />
            </button>
          ))}
        </div>
      )}

      {c.type === 'word_cloud' && ans.type === 'word_cloud' && (
        <div className="grid gap-2">
          <p className="text-sm text-slate-600">{c.maxWords > 1 ? `Gửi tối đa ${c.maxWords} từ hoặc cụm từ ngắn.` : 'Gửi một từ hoặc cụm từ ngắn.'} Các từ sẽ hiện thành đám mây trên màn hình lớp.</p>
          {ans.words.map((w, i) => (
            <input key={i} className="input" aria-label={`Từ khóa ${i + 1}`} disabled={locked} maxLength={40} value={w}
              onChange={(e) => set({ type: 'word_cloud', words: ans.words.map((x, k) => (k === i ? e.target.value : x)) })} placeholder={`Từ khóa ${i + 1}`} />
          ))}
        </div>
      )}

      {c.type === 'open_text' && ans.type === 'open_text' && (
        <textarea className="input min-h-28" aria-label="Câu trả lời" disabled={locked} maxLength={1000} value={ans.text} onChange={(e) => set({ type: 'open_text', text: e.target.value })} placeholder="Viết câu trả lời của em…" />
      )}

      {c.type === 'mcq' && ans.type === 'mcq' && (
        <div className="grid gap-2">
          {c.options.map((o, i) => (
            <button
              key={i}
              type="button"
              disabled={locked}
              aria-pressed={ans.choice === i}
              onClick={() => set({ type: 'mcq', choice: i })}
              className={`flex min-h-12 items-start gap-3 rounded-xl border-2 p-3 text-left transition ${ans.choice === i ? 'border-navy-700 bg-navy-50' : 'border-slate-200 bg-white hover:border-navy-600/40'}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${ans.choice === i ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-700'}`}>{LETTERS[i]}</span>
              <MathText text={o} />
            </button>
          ))}
        </div>
      )}

      {c.type === 'true_false' && ans.type === 'true_false' && (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {c.statements.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 p-3">
              <div className="min-w-0 flex-1"><b>{'abcdef'[i]})</b> <MathText text={s} /></div>
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  disabled={locked}
                  aria-label={`Ý ${'abcdef'[i]} ${v ? 'Đúng' : 'Sai'}`}
                  aria-pressed={ans.values[i] === v}
                  onClick={() => set({ type: 'true_false', values: ans.values.map((x, k) => (k === i ? v : x)) })}
                  className={`min-h-10 w-16 rounded-lg border-2 text-sm font-semibold ${ans.values[i] === v ? (v ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-red-500 bg-red-50 text-red-700') : 'border-slate-200 bg-white'}`}
                >
                  {v ? 'Đúng' : 'Sai'}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {c.type === 'short_answer' && ans.type === 'short_answer' && (
        <input className="input" aria-label="Câu trả lời" disabled={locked} maxLength={500} value={ans.text} onChange={(e) => set({ type: 'short_answer', text: e.target.value })} placeholder="Nhập đáp số (vd. 1,5)" />
      )}

      {c.type === 'essay' && ans.type === 'essay' && (
        <textarea className="input min-h-40" aria-label="Bài làm" disabled={locked} maxLength={5000} value={ans.text} onChange={(e) => set({ type: 'essay', text: e.target.value })} placeholder="Trình bày bài làm…" />
      )}

      {c.type === 'fill_blank' && ans.type === 'fill_blank' && (
        <div className="grid gap-2">
          {ans.blanks.map((b, i) => (
            <label key={i} className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-sm font-semibold text-slate-600">Chỗ ({i + 1})</span>
              <input className="input" aria-label={`Chỗ trống ${i + 1}`} disabled={locked} maxLength={300} value={b} onChange={(e) => set({ type: 'fill_blank', blanks: ans.blanks.map((x, k) => (k === i ? e.target.value : x)) })} />
            </label>
          ))}
        </div>
      )}

      {c.type === 'matching' && ans.type === 'matching' && (
        <div className="space-y-3">
          <ol className="grid gap-1 rounded-xl bg-navy-50 p-3 text-sm">
            {c.right.map((r, i) => (
              <li key={i}><b>{LETTERS[i]}.</b> <MathText text={r} /></li>
            ))}
          </ol>
          {c.left.map((l, i) => (
            <label key={i} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1"><b>{i + 1}.</b> <MathText text={l} /></span>
              <select
                className="input w-28"
                aria-label={`Ghép mục ${i + 1}`}
                disabled={locked}
                value={ans.map[i] ?? ''}
                onChange={(e) => set({ type: 'matching', map: ans.map.map((x, k) => (k === i ? (e.target.value === '' ? null : Number(e.target.value)) : x)) })}
              >
                <option value="">—</option>
                {c.right.map((_, k) => <option key={k} value={k}>{LETTERS[k]}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}

      {!locked && (
        <div className="flex items-center gap-3">
          <button className="btn-accent flex-1" disabled={busy || !complete(ans)} onClick={() => void submit()}>
            {q.myAnswer ? (survey ? 'Gửi lại' : 'Nộp lại') : survey ? 'Gửi' : 'Nộp bài'}
          </button>
          {savedOk && <span className="text-sm font-semibold text-emerald-700" role="status">✓ Đã {survey ? 'gửi' : 'nộp'}</span>}
        </div>
      )}
      {locked && !q.revealed && survey && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">{q.myAnswer ? 'Em đã gửi câu trả lời. Cảm ơn em!' : 'Hoạt động đã kết thúc.'}</p>}
      {locked && !q.revealed && !survey && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">{q.myAnswer ? 'Em đã nộp bài. ' : 'Em chưa nộp câu này. '}Chờ giáo viên công bố đáp án…</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      {q.result && survey && (
        <p className="rounded-xl border-2 border-navy-100 bg-navy-50 p-3 text-sm" data-testid="result">
          {q.result.answered ? 'Em đã tham gia hoạt động. Kết quả của cả lớp đang được chiếu trên màn hình.' : 'Em chưa tham gia hoạt động này.'}
        </p>
      )}
      {q.result && !survey && (
        <div className={`space-y-2 rounded-xl border-2 p-3 ${q.result.isCorrect ? 'border-emerald-500 bg-emerald-50' : q.result.score === null ? 'border-amber-400 bg-amber-50' : 'border-red-400 bg-red-50'}`} data-testid="result">
          <div className="font-bold">
            {!q.result.answered ? 'Em chưa trả lời câu này' : q.result.score === null ? 'Bài tự luận đang chờ giáo viên chấm' : q.result.isCorrect ? 'Chính xác!' : 'Chưa chính xác'}
            {q.result.score !== null && ` · ${fmt(q.result.score)}/${fmt(q.result.maxScore)} điểm`}
          </div>
          <div className="text-sm"><b>Đáp án:</b> <MathText text={q.result.correctAnswer} /></div>
          {q.result.explanation && <div className="text-sm text-slate-700"><b>Giải thích:</b> <MathText text={q.result.explanation} /></div>}
        </div>
      )}
    </section>
  );
}
