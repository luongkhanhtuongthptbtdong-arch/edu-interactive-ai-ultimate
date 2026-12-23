import { useCallback, useEffect, useRef, useState } from 'react';
import { ITEM_LABELS, type LiveItemType } from '@edu/ai-engine';
import { api, ApiError, watchSession, type SessionDetail, type SessionSummary, type User } from './api';
import { MathText } from './MathText';
import { addSlideWithText, insertPng, insertSvg, readyOffice, type Capabilities } from './office';
import { joinSlidePng, questionSlideBoxes } from './content';
import { latexToSvg } from './mathsvg';

type Tab = 'live' | 'formula';

export function App() {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>('live');
  useEffect(() => {
    void readyOffice().then(setCaps);
  }, []);

  if (!caps) return <div className="p-4 text-sm text-slate-500">Đang khởi động…</div>;
  return (
    <div className="min-h-screen text-sm">
      <header className="flex items-center gap-2 bg-navy-900 px-3 py-2 text-white">
        <span className="rounded bg-gold-500 px-1.5 text-xs font-bold text-navy-950">EDU</span>
        <span className="flex-1 truncate font-semibold">EDU INTERACTIVE</span>
        {user && (
          <button className="text-xs underline" onClick={() => void api.logout().then(() => setUser(null))}>
            Đăng xuất
          </button>
        )}
      </header>
      {!caps.inPowerPoint && (
        <div role="alert" className="m-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="not-in-office">
          Task pane đang mở ngoài PowerPoint (hoặc không tải được Office.js từ Microsoft): chức năng chèn vào slide bị tắt. Hãy mở bằng nút EDU INTERACTIVE trên thanh Home của PowerPoint.
        </div>
      )}
      {caps.inPowerPoint && (!caps.slides || !caps.svg) && (
        <div className="m-3 rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-600" data-testid="caps-note">
          PowerPoint này {caps.slides ? '' : 'chưa hỗ trợ thêm slide/hộp chữ (PowerPointApi 1.4)'}{!caps.slides && !caps.svg ? ' và ' : ''}{caps.svg ? '' : 'chưa hỗ trợ chèn SVG (ImageCoercion 1.2)'}. Các chức năng đó sẽ bị tắt.
        </div>
      )}
      <nav className="flex border-b border-slate-200 bg-white" role="tablist">
        {([['live', 'Lớp học trực tiếp'], ['formula', 'Chèn công thức']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`flex-1 border-b-2 px-2 py-2 font-semibold ${tab === id ? 'border-gold-500 text-navy-900' : 'border-transparent text-slate-500'}`}>{label}</button>
        ))}
      </nav>
      <main className="p-3">
        {tab === 'formula' ? <FormulaTab caps={caps} /> : user ? <LiveTab caps={caps} /> : <Login onLogin={setUser} />}
      </main>
    </div>
  );
}

/** Task pane mở từ https://localhost: ứng dụng EDU chạy "Lớp học trên máy này" → đăng nhập bằng mã ghép nối. */
const ON_THIS_PC = typeof location !== 'undefined' && location.protocol === 'https:' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [usePair, setUsePair] = useState(ON_THIS_PC);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      onLogin(usePair ? await api.pair(code.replace(/\D/g, '')) : await api.login(email.trim(), password));
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="space-y-3" onSubmit={submit}>
      {usePair ? (
        <>
          <p className="text-slate-600">Trong ứng dụng EDU INTERACTIVE trên máy này, vào <b>Lớp học tương tác trực tiếp → PowerPoint Add-in</b>, bấm <b>Lấy mã ghép nối</b> rồi nhập mã 6 số vào đây.</p>
          <div>
            <label className="label" htmlFor="pc">Mã ghép nối</label>
            <input id="pc" className="input text-center font-mono text-2xl tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} required pattern="\s*\d{3}\s?\d{3}\s*" autoFocus />
          </div>
        </>
      ) : (
        <>
          <p className="text-slate-600">Đăng nhập bằng tài khoản giáo viên EDU INTERACTIVE (cần bản quyền còn hiệu lực).</p>
          <div>
            <label className="label" htmlFor="em">Email</label>
            <input id="em" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="pw">Mật khẩu</label>
            <input id="pw" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        </>
      )}
      {err && <p role="alert" className="text-red-700">{err}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang đăng nhập…' : usePair ? 'Kết nối' : 'Đăng nhập'}</button>
      <button type="button" className="w-full text-xs text-slate-500 underline" onClick={() => { setUsePair(!usePair); setErr(null); }}>
        {usePair ? 'Đăng nhập bằng email và mật khẩu (máy chủ của trường)' : 'Dùng mã ghép nối (Lớp học trên máy này)'}
      </button>
      <p className="text-xs text-slate-500">Phiên đăng nhập chỉ giữ trong bộ nhớ task pane; đóng task pane là đăng xuất.</p>
    </form>
  );
}

function useAction() {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ kind: 'ok', text: await fn() });
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }, []);
  const view = msg && <p role={msg.kind === 'err' ? 'alert' : 'status'} className={msg.kind === 'err' ? 'text-red-700' : 'text-emerald-700'}>{msg.text}</p>;
  return { run, busy, view };
}

function LiveTab({ caps }: { caps: Capabilities }) {
  const [list, setList] = useState<SessionSummary[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api.sessions().then((s) => (setList(s), setErr(null)), (e: ApiError) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  if (sel) return <SessionControl id={sel} caps={caps} onBack={() => (setSel(null), load())} />;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-navy-900">Phiên lớp học</h2>
        <button className="text-xs underline" onClick={load}>Tải lại</button>
      </div>
      {err && <p role="alert" className="text-red-700">{err}</p>}
      {!list ? <p className="text-slate-500">Đang tải…</p> : list.filter((s) => s.status === 'open').length === 0 ? (
        <p className="text-slate-500">Chưa có phiên đang mở. Tạo phiên trong ứng dụng EDU INTERACTIVE (Lớp học tương tác trực tiếp) rồi bấm Tải lại.</p>
      ) : (
        <ul className="space-y-2">
          {list.filter((s) => s.status === 'open').map((s) => (
            <li key={s.id}>
              <button className="w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:bg-navy-50" onClick={() => setSel(s.id)}>
                <div className="font-semibold">{s.title}</div>
                <div className="text-xs text-slate-500">Mã {s.joinCode} · {s.questions} câu · {s.participants} học sinh{s.className ? ` · ${s.className}` : ''}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SessionControl({ id, caps, onBack }: { id: string; caps: Capabilities; onBack: () => void }) {
  const [d, setD] = useState<SessionDetail | null>(null);
  const [conn, setConn] = useState<'live' | 'offline'>('offline');
  const [err, setErr] = useState<string | null>(null);
  const { run, busy, view } = useAction();
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const load = useCallback(() => {
    api.session(id).then((x) => (setD(x), setErr(null)), (e: Error) => setErr(e.message));
  }, [id]);
  useEffect(() => {
    load();
    // Gộp các thông báo dồn dập (cả lớp nộp bài cùng lúc) thành một lần tải lại.
    const stop = watchSession(id, () => {
      clearTimeout(pending.current);
      pending.current = setTimeout(load, 400);
    }, setConn);
    return () => {
      stop();
      clearTimeout(pending.current);
    };
  }, [id, load]);

  if (!d) return <p className="text-slate-500">{err ?? 'Đang tải phiên…'}</p>;
  const online = d.participants.filter((p) => p.online).length;
  const act = (qid: string, a: 'open' | 'close' | 'reveal') =>
    run(async () => {
      setD(await api.act(d.id, qid, a));
      return a === 'open' ? 'Đã mở câu hỏi cho học sinh.' : a === 'close' ? 'Đã ngừng nhận bài.' : 'Đã công bố đáp án trên thiết bị học sinh.';
    });

  return (
    <div className="space-y-3">
      <button className="text-xs underline" onClick={onBack}>← Danh sách phiên</button>
      <div className="rounded-lg border border-slate-200 bg-white p-2">
        <div className="font-semibold">{d.title}</div>
        <div className="text-xs text-slate-600">
          Mã <b data-testid="join-code">{d.joinCode}</b> · {d.participants.length} học sinh ({online} trực tuyến) ·{' '}
          <span className={conn === 'live' ? 'text-emerald-700' : 'text-amber-700'}>{conn === 'live' ? 'Cập nhật trực tiếp' : 'Đang kết nối…'}</span>
        </div>
        {!d.publicBaseUrlConfigured && <p className="mt-1 text-xs text-amber-800">Máy chủ chưa đặt PUBLIC_BASE_URL: đường dẫn vào lớp có thể không mở được từ điện thoại học sinh.</p>}
      </div>
      <button className="btn-accent w-full" disabled={busy || !caps.image}
        onClick={() => run(async () => {
          const png = await joinSlidePng(d.title, d.joinCode, d.joinUrl);
          if (caps.slides) await addSlideWithText([]);
          await insertPng(png, 960, 540, { left: 0, top: 0 });
          return caps.slides ? 'Đã thêm slide "Vào lớp" (mã + QR) ở cuối bài.' : 'Đã chèn ảnh "Vào lớp" (mã + QR) vào slide đang chọn.';
        })}>
        Chèn slide mã vào lớp + QR
      </button>
      {view}
      <ol className="space-y-2">
        {d.questions.map((q) => (
          <li key={q.id} className={`rounded-lg border bg-white p-2 ${d.currentQuestionId === q.id ? 'border-gold-500' : 'border-slate-200'}`} aria-label={`Câu ${q.seq}`}>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span><b className="text-navy-900">Câu {q.seq}</b> · {ITEM_LABELS[q.question.type as LiveItemType]}</span>
              <span data-testid={`status-${q.seq}`}>{q.revealed ? 'Đã công bố' : q.status === 'open' ? 'Đang mở' : q.status === 'closed' ? 'Đã đóng' : 'Chưa mở'}</span>
            </div>
            <div className="my-1 line-clamp-3"><MathText text={q.question.stem} /></div>
            <div className="text-xs text-slate-600" data-testid={`answered-${q.seq}`}>Đã trả lời: {q.stats.answered}/{d.participants.length}{q.status !== 'pending' ? ` · Đúng: ${q.stats.correct}` : ''}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {q.status !== 'open' && !q.revealed && <button className="btn-primary min-h-8 px-2 text-xs" disabled={busy} onClick={() => act(q.id, 'open')}>Mở</button>}
              {q.status === 'open' && <button className="btn-ghost min-h-8 px-2 text-xs" disabled={busy} onClick={() => act(q.id, 'close')}>Ngừng nhận</button>}
              {q.status !== 'pending' && !q.revealed && <button className="btn-ghost min-h-8 px-2 text-xs" disabled={busy} onClick={() => act(q.id, 'reveal')}>Công bố đáp án</button>}
              <button className="btn-ghost min-h-8 px-2 text-xs" disabled={busy || !caps.slides} title={caps.slides ? '' : 'Cần PowerPointApi 1.4'}
                onClick={() => run(async () => {
                  const n = await addSlideWithText(questionSlideBoxes(q.question, q.seq, q.rightOrder));
                  return `Đã thêm slide ${n}: Câu ${q.seq} (không kèm đáp án).`;
                })}>
                Thêm thành slide
              </button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function FormulaTab({ caps }: { caps: Capabilities }) {
  const [latex, setLatex] = useState('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  const [size, setSize] = useState(48);
  const [color, setColor] = useState('#0B1F3A');
  const [preview, setPreview] = useState<{ svg: string; w: number; h: number } | null>(null);
  const [perr, setPerr] = useState<string | null>(null);
  const { run, busy, view } = useAction();
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      latexToSvg(latex, { color, heightPx: size }).then(
        (r) => alive && (setPreview({ svg: r.svg, w: r.widthPx, h: r.heightPx }), setPerr(null)),
        (e: Error) => alive && (setPreview(null), setPerr(e.message)),
      );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [latex, size, color]);
  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor="tex">Công thức LaTeX</label>
        <textarea id="tex" className="input font-mono" rows={3} value={latex} onChange={(e) => setLatex(e.target.value)} spellCheck={false} />
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="label" htmlFor="sz">Cỡ (chiều cao, pt)</label>
          <input id="sz" className="input" type="number" min={12} max={300} value={size} onChange={(e) => setSize(Math.max(12, Math.min(300, Number(e.target.value) || 48)))} />
        </div>
        <div>
          <label className="label" htmlFor="col">Màu</label>
          <input id="col" className="h-11 w-14 rounded border border-slate-300" type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} />
        </div>
      </div>
      <div className="flex min-h-20 items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-white p-2" aria-label="Xem trước công thức" data-testid="formula-preview">
        {perr ? <span role="alert" className="text-red-700">{perr}</span> : preview ? <img alt="Xem trước công thức" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.svg)}`} style={{ maxWidth: '100%' }} /> : '…'}
      </div>
      <button className="btn-primary w-full" disabled={busy || !preview || !caps.svg}
        onClick={() => run(async () => {
          await insertSvg(preview!.svg, preview!.w, preview!.h);
          return 'Đã chèn công thức (ảnh SVG) vào slide đang chọn.';
        })}>
        Chèn công thức vào slide
      </button>
      {view}
      <p className="text-xs text-slate-500">
        Công thức được chèn dưới dạng ảnh vector SVG (sắc nét khi phóng to, không sửa được như phương trình gốc của PowerPoint). Muốn sửa: chỉnh LaTeX ở đây và chèn lại.
      </p>
    </div>
  );
}
