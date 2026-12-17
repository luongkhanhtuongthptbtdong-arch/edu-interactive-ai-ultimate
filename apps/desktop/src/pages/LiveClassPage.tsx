import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown, ArrowUp, CheckCircle2, Eye, FileDown, Lock, Maximize2, Play, Plus, Radio, Square, Trash2, Users, X,
} from 'lucide-react';
import { revealAnswer, LEVEL_LABELS, QUESTION_LEVELS, QUESTION_TYPES, SUBJECTS, TYPE_LABELS, type Question, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import { api, edu, type BankItem } from '../lib/bridge';
import type { ClassInfo, ResponseRow, SessionDetail, SessionQuestion, SessionSummary } from '../lib/live-types';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';
import { MathText } from '../components/MathText';
import { QuestionView } from '../components/QuestionView';
import { BarList } from '../components/BarList';
import { fmtDate } from '../lib/format';

type View = { kind: 'list' } | { kind: 'create' } | { kind: 'control'; id: string };
const fmt = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

export function LiveClassPage() {
  const [view, setView] = useState<View>({ kind: 'list' });
  if (view.kind === 'create') return <CreateSession onCancel={() => setView({ kind: 'list' })} onCreated={(id) => setView({ kind: 'control', id })} />;
  if (view.kind === 'control') return <Control id={view.id} onBack={() => setView({ kind: 'list' })} />;
  return <SessionList onCreate={() => setView({ kind: 'create' })} onOpen={(id) => setView({ kind: 'control', id })} />;
}

function SessionList({ onCreate, onOpen }: { onCreate: () => void; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ sessions: SessionSummary[] }>('GET', '/api/live/sessions').then((r) => setRows(r.sessions), (e: Error) => { setError(e.message); setRows([]); });
  }, []);
  return (
    <div>
      <PageHeader
        title="Lớp học tương tác trực tiếp"
        subtitle="Học sinh dùng điện thoại/máy tính quét mã QR hoặc nhập mã 6 số để trả lời; kết quả hiện ngay trên máy giáo viên."
        actions={<button className="btn-primary" onClick={onCreate}><Plus className="h-4 w-4" /> Tạo phiên mới</button>}
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {!rows ? <Spinner /> : rows.length === 0 ? (
        <div className="card text-sm text-slate-500">Chưa có phiên học nào. Bấm “Tạo phiên mới”, chọn câu hỏi từ ngân hàng rồi chiếu mã cho học sinh.</div>
      ) : (
        <div className="card p-0">
          <table className="table">
            <thead><tr><th>Phiên học</th><th>Lớp</th><th>Mã</th><th>Câu hỏi</th><th>Học sinh</th><th>Trạng thái</th><th>Tạo lúc</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-800/50" onClick={() => onOpen(s.id)}>
                  <td className="font-semibold"><button className="text-left hover:underline" onClick={() => onOpen(s.id)}>{s.title}</button></td>
                  <td>{s.className ?? (s.mode === 'open' ? 'Tự do' : '—')}</td>
                  <td className="font-mono">{s.status === 'open' ? s.joinCode : '—'}</td>
                  <td>{s.questions}</td>
                  <td>{s.participants}</td>
                  <td>{s.status === 'open' ? <Badge tone="green">Đang mở</Badge> : <Badge>Đã kết thúc</Badge>}</td>
                  <td>{fmtDate(s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ======================= Tạo phiên =======================

interface Picked { key: string; question: Question; points: number | null }
const defaultPoints = (q: Question) =>
  q.points ?? (q.type === 'mcq' ? 0.25 : q.type === 'true_false' ? 1 : q.type === 'short_answer' ? 0.5 : q.type === 'essay' ? q.rubric.reduce((s, r) => s + r.points, 0) || 1 : 1);

function CreateSession({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'roster' | 'open'>('roster');
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [classId, setClassId] = useState<string>('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ classes: ClassInfo[] }>('GET', '/api/classes').then(
      (r) => {
        const active = r.classes.filter((c) => !c.archived);
        setClasses(active);
        if (active[0]) setClassId(active[0].id);
        else setMode('open');
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<SessionDetail>('POST', '/api/live/sessions', {
        title: title.trim(),
        mode,
        classId: classId || null,
        questions: picked.map((p) => ({ question: p.question, ...(p.points !== null ? { points: p.points } : {}) })),
      });
      onCreated(r.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= picked.length) return;
    const n = [...picked];
    [n[i], n[j]] = [n[j]!, n[i]!];
    setPicked(n);
  };
  const total = picked.reduce((s, p) => s + (p.points ?? defaultPoints(p.question)), 0);

  return (
    <div>
      <PageHeader title="Tạo phiên học trực tiếp" actions={<button className="btn-ghost" onClick={onCancel}><X className="h-4 w-4" /> Hủy</button>} />
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card space-y-3">
          <div>
            <label className="label" htmlFor="live-title">Tên phiên học</label>
            <input id="live-title" className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Ôn tập chương 1 — Hàm số" />
          </div>
          <fieldset className="space-y-1">
            <legend className="label">Cách học sinh vào lớp</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="mode" checked={mode === 'roster'} disabled={!classes.length} onChange={() => setMode('roster')} />
              <span><b>Theo danh sách lớp</b> — học sinh nhập mã học sinh riêng; điểm được ghi vào thống kê từng em.</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="mode" checked={mode === 'open'} onChange={() => setMode('open')} />
              <span><b>Tự do</b> — học sinh tự nhập tên (phù hợp lớp chưa có danh sách, khách mời).</span>
            </label>
          </fieldset>
          <div>
            <label className="label" htmlFor="live-class">Lớp</label>
            <select id="live-class" className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {mode === 'open' && <option value="">— Không gắn lớp —</option>}
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.studentCount} HS)</option>)}
            </select>
            {!classes.length && <p className="mt-1 text-xs text-slate-500">Chưa có lớp: tạo lớp ở mục “Quản lý lớp học và học sinh” để dùng chế độ theo danh sách.</p>}
          </div>
          <h3 className="pt-2 font-semibold">Câu hỏi đã chọn ({picked.length}) · tổng {fmt(total)} điểm</h3>
          {picked.length === 0 && <p className="text-sm text-slate-500">Chọn câu hỏi ở khung bên cạnh.</p>}
          <ol className="space-y-2">
            {picked.map((p, i) => (
              <li key={p.key} className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 text-sm dark:border-navy-800">
                <b className="w-6 shrink-0">{i + 1}.</b>
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2"><MathText text={p.question.stem} /></div>
                  <div className="mt-1 flex flex-wrap gap-1"><Badge tone="navy">{TYPE_LABELS[p.question.type]}</Badge><Badge tone="gold">{LEVEL_LABELS[p.question.level]}</Badge></div>
                </div>
                <label className="flex items-center gap-1 text-xs">
                  Điểm
                  <input className="input w-20 py-1" type="number" min={0} max={100} step={0.05} aria-label={`Điểm câu ${i + 1}`}
                    value={p.points ?? defaultPoints(p.question)}
                    onChange={(e) => setPicked(picked.map((x) => (x.key === p.key ? { ...x, points: e.target.value === '' ? null : Number(e.target.value) } : x)))} />
                </label>
                <button className="btn-ghost px-1.5 py-1" aria-label="Lên" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
                <button className="btn-ghost px-1.5 py-1" aria-label="Xuống" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
                <button className="btn-ghost px-1.5 py-1" aria-label="Bỏ câu" onClick={() => setPicked(picked.filter((x) => x.key !== p.key))}><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ol>
          {error && <Alert kind="error">{error}</Alert>}
          <button className="btn-accent" disabled={busy || !title.trim() || !picked.length || (mode === 'roster' && !classId)} onClick={() => void create()}>
            <Radio className="h-4 w-4" /> Tạo phiên và lấy mã vào lớp
          </button>
        </section>
        <BankBrowser pickedKeys={new Set(picked.map((p) => p.key))} onAdd={(items) => setPicked([...picked, ...items.map((it) => ({ key: it.id, question: it.question, points: null }))])} />
      </div>
    </div>
  );
}

function BankBrowser({ pickedKeys, onAdd }: { pickedKeys: Set<string>; onAdd: (items: BankItem[]) => void }) {
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [type, setType] = useState<QuestionType | ''>('');
  const [level, setLevel] = useState<QuestionLevel | ''>('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      void edu()
        .questions.list({ ...(subject ? { subject } : {}), ...(grade ? { grade: Number(grade) } : {}), ...(type ? { type } : {}), ...(level ? { level } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
        .then((r) => (r.ok ? (setItems(r.data), setError(null)) : setError(r.error.message)));
    }, 200);
    return () => clearTimeout(t);
  }, [subject, grade, type, level, q]);
  const avail = (items ?? []).filter((it) => !pickedKeys.has(it.id));
  return (
    <section className="card space-y-3" aria-label="Ngân hàng câu hỏi">
      <h3 className="font-semibold">Ngân hàng câu hỏi</h3>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <select className="input" aria-label="Môn" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Mọi môn</option>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input" aria-label="Lớp" value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">Mọi khối</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
        <select className="input" aria-label="Dạng" value={type} onChange={(e) => setType(e.target.value as QuestionType | '')}><option value="">Mọi dạng</option>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
        <select className="input" aria-label="Mức độ" value={level} onChange={(e) => setLevel(e.target.value as QuestionLevel | '')}><option value="">Mọi mức độ</option>{QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select>
        <input className="input" aria-label="Tìm câu hỏi" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {!items ? <Spinner /> : avail.length === 0 ? <p className="text-sm text-slate-500">Không có câu hỏi phù hợp (thêm câu hỏi ở mục Ngân hàng câu hỏi).</p> : (
        <>
          <ul className="max-h-[28rem] space-y-1 overflow-y-auto">
            {avail.map((it) => (
              <li key={it.id}>
                <label className="flex gap-2 rounded p-1.5 text-sm hover:bg-slate-50 dark:hover:bg-navy-800">
                  <input type="checkbox" aria-label={`Chọn: ${it.question.stem.slice(0, 60)}`} checked={chosen.includes(it.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, it.id] : chosen.filter((x) => x !== it.id))} />
                  <span className="min-w-0">
                    <MathText text={it.question.stem} />{' '}
                    <Badge tone="navy">{TYPE_LABELS[it.question.type]}</Badge> <Badge tone="gold">{LEVEL_LABELS[it.question.level]}</Badge> <Badge>{it.subject} {it.grade}</Badge>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={!chosen.length} onClick={() => { onAdd(avail.filter((it) => chosen.includes(it.id))); setChosen([]); }}>
              <Plus className="h-4 w-4" /> Thêm {chosen.length} câu vào phiên
            </button>
            <button className="btn-ghost" onClick={() => setChosen(avail.map((it) => it.id))}>Chọn tất cả ({avail.length})</button>
          </div>
        </>
      )}
    </section>
  );
}

// ======================= Điều khiển phiên =======================

function useQr(url: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setSrc(null);
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#0b1f3aff', light: '#ffffffff' } }).then((d) => alive && setSrc(d), () => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [url]);
  return src;
}

const isLocalUrl = (u: string) => /^https?:\/\/(localhost|127\.|\[::1\])/.test(u);

function Control({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [conn, setConn] = useState<{ status: string; message?: string }>({ status: 'connecting' });
  const [selected, setSelected] = useState<string | null>(null);
  const [projector, setProjector] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [responsesTick, setResponsesTick] = useState(0);
  const loading = useRef(false);
  const pending = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) {
      pending.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        pending.current = false;
        const r = await api<SessionDetail>('GET', `/api/live/sessions/${id}`);
        setD(r);
        setError(null);
      } while (pending.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      loading.current = false;
    }
  }, [id]);

  useEffect(() => {
    void load();
    void edu().live.watch(id);
    // Gộp các sự kiện dồn dập (cả lớp nộp bài cùng lúc) thành tối đa ~2 lần tải lại mỗi giây.
    let timer: ReturnType<typeof setTimeout> | null = null;
    let responses = false;
    const offE = edu().live.onEvent((e) => {
      if (e.sessionId !== id) return;
      if (e.kind === 'responses') responses = true;
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void load();
        if (responses) setResponsesTick((t) => t + 1);
        responses = false;
      }, 400);
    });
    const offS = edu().live.onStatus((s) => s.sessionId === id && setConn({ status: s.status, message: s.message }));
    return () => {
      if (timer) clearTimeout(timer);
      offE();
      offS();
      void edu().live.watch(null);
    };
  }, [id, load]);

  // Dự phòng khi mất WebSocket: tải lại định kỳ.
  useEffect(() => {
    if (conn.status === 'live' || d?.status === 'ended') return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [conn.status, d?.status, load]);

  const qr = useQr(d && d.status === 'open' ? d.joinUrl : null);
  const current = d?.questions.find((q) => q.id === (selected ?? d.currentQuestionId)) ?? d?.questions[0] ?? null;

  const act = async (path: string, method = 'POST') => {
    setError(null);
    try {
      const r = await api<SessionDetail>(method, `/api/live/sessions/${id}${path}`);
      if (r && 'questions' in r) setD(r);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!d) return error ? <Alert kind="error">{error}</Alert> : <Spinner />;
  const online = d.participants.filter((p) => p.online).length;
  return (
    <div className="space-y-4">
      <PageHeader
        title={d.title}
        subtitle={`${d.className ? `Lớp ${d.className} · ` : ''}${d.mode === 'roster' ? 'Theo danh sách lớp' : 'Tự do'} · tạo ${fmtDate(d.createdAt)}`}
        actions={
          <>
            <button className="btn-ghost" onClick={onBack}>← Danh sách phiên</button>
            <button className="btn-ghost" onClick={async () => { setSaved(null); const r = await edu().live.exportCsv(id, `bang-diem-${d.title}`); if (!r.ok) setError(r.error.message); else if (r.data) setSaved(r.data); }}><FileDown className="h-4 w-4" /> Bảng điểm CSV</button>
            {d.status === 'open' ? (
              <button className="btn-danger" onClick={() => setConfirmEnd(true)}><Square className="h-4 w-4" /> Kết thúc phiên</button>
            ) : (
              <button className="btn-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Xóa phiên</button>
            )}
          </>
        }
      />
      {error && <Alert kind="error">{error}</Alert>}
      {saved && <Alert kind="success">Đã lưu bảng điểm: {saved}</Alert>}

      {d.status === 'open' ? (
        <section className="card flex flex-wrap items-center gap-6">
          {qr && <img src={qr} alt={`Mã QR vào lớp: ${d.joinUrl}`} className="h-40 w-40 rounded-lg border border-slate-200 bg-white p-1" />}
          <div className="space-y-1">
            <div className="label">Mã vào lớp</div>
            <div className="font-mono text-5xl font-black tracking-[0.2em] text-navy-900 dark:text-gold-400" data-testid="join-code">{d.joinCode}</div>
            <div className="text-sm">Học sinh mở: <span className="font-mono font-semibold" data-testid="join-url">{d.joinUrl}</span></div>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
              <Badge tone={conn.status === 'live' ? 'green' : 'amber'}>{conn.status === 'live' ? 'Thời gian thực' : conn.message ?? 'Đang kết nối…'}</Badge>
              <span className="flex items-center gap-1"><Users className="h-4 w-4" /> <b data-testid="joined-count">{d.participants.length}</b>{d.rosterSize !== null && d.mode === 'roster' ? `/${d.rosterSize}` : ''} đã vào · {online} đang kết nối</span>
            </div>
          </div>
          <button className="btn-accent ml-auto" onClick={() => setProjector(true)}><Maximize2 className="h-4 w-4" /> Chiếu lên màn hình</button>
          {isLocalUrl(d.joinUrl) && (
            <div className="w-full">
              <Alert kind="warn">
                Địa chỉ trên là <b>localhost</b> — điện thoại học sinh không mở được. Quản trị máy chủ cần đặt <code>PUBLIC_BASE_URL</code> (địa chỉ IP mạng LAN hoặc tên miền HTTPS của máy chủ),
                hoặc ứng dụng cần kết nối máy chủ bằng địa chỉ mạng LAN (Cài đặt → Máy chủ).
              </Alert>
            </div>
          )}
        </section>
      ) : (
        <Alert>Phiên đã kết thúc lúc {fmtDate(d.endedAt)}. Học sinh vẫn xem được tổng điểm của mình; giáo viên vẫn chấm tự luận và xuất bảng điểm được.</Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-[20rem_1fr_20rem]">
        <section className="card p-2" aria-label="Danh sách câu hỏi">
          <ol className="space-y-1">
            {d.questions.map((q) => (
              <li key={q.id}>
                <button
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${current?.id === q.id ? 'bg-navy-100 dark:bg-navy-800' : 'hover:bg-slate-50 dark:hover:bg-navy-800/50'}`}
                  onClick={() => setSelected(q.id)}
                >
                  <b className="w-7 shrink-0">C{q.seq}</b>
                  <span className="min-w-0 flex-1 truncate">{q.question.stem.replace(/\$/g, '')}</span>
                  <QStatus q={q} />
                  <span className="w-8 text-right text-xs tabular-nums text-slate-500">{q.stats.answered}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        {current && <QuestionPanel key={current.id} d={d} q={current} onAct={act} tick={responsesTick} onScored={load} />}

        <section className="card space-y-2" aria-label="Học sinh trong phiên">
          <h3 className="font-semibold">Học sinh ({d.participants.length})</h3>
          {d.participants.length === 0 && <p className="text-sm text-slate-500">Chưa có học sinh vào lớp.</p>}
          <ul className="max-h-[32rem] space-y-1 overflow-y-auto text-sm">
            {d.participants.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded px-1 py-1">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${p.online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} title={p.online ? 'Đang kết nối' : 'Không kết nối'} />
                <span className="min-w-0 flex-1 truncate">{p.displayName}</span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300" title={`Đã làm ${p.answered} câu`}>{fmt(p.score)}/{fmt(p.maxScore)}</span>
                {p.pendingManual > 0 && <Badge tone="amber">{p.pendingManual} chờ chấm</Badge>}
                {d.status === 'open' && (
                  <button className="text-slate-400 hover:text-red-600" aria-label={`Mời ${p.displayName} ra khỏi phiên`} title="Mời ra khỏi phiên"
                    onClick={() => { if (confirm(`Mời ${p.displayName} ra khỏi phiên? Bài làm trong phiên của em sẽ bị xóa.`)) void act(`/participants/${p.id}`, 'DELETE').then(load); }}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {projector && <Projector d={d} q={current} qr={qr} onClose={() => setProjector(false)} />}
      {confirmEnd && (
        <Modal title="Kết thúc phiên học?" onClose={() => setConfirmEnd(false)}>
          <div className="space-y-3">
            <p className="text-sm">Học sinh sẽ không nộp bài được nữa và xem được tổng điểm của mình. Mã vào lớp được giải phóng.</p>
            <button className="btn-danger" onClick={() => { setConfirmEnd(false); void act('/end'); }}>Kết thúc phiên</button>
          </div>
        </Modal>
      )}
      {confirmDelete && (
        <Modal title="Xóa phiên học?" onClose={() => setConfirmDelete(false)}>
          <div className="space-y-3">
            <Alert kind="warn">Xóa vĩnh viễn phiên, danh sách người tham gia và toàn bộ bài làm. Không thể hoàn tác.</Alert>
            <button className="btn-danger" onClick={async () => { try { await api('DELETE', `/api/live/sessions/${id}`); onBack(); } catch (e) { setError((e as Error).message); setConfirmDelete(false); } }}>Xóa vĩnh viễn</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function QStatus({ q }: { q: SessionQuestion }) {
  if (q.revealed) return <Badge tone="navy">Đã công bố</Badge>;
  if (q.status === 'open') return <Badge tone="green">Đang mở</Badge>;
  if (q.status === 'closed') return <Badge>Đã đóng</Badge>;
  return <Badge tone="slate">Chưa mở</Badge>;
}

function distributionItems(q: SessionQuestion, reveal: boolean) {
  const qq = q.question;
  const dist = q.stats.distribution;
  if (!dist) return null;
  if (qq.type === 'mcq') return dist.map((n, i) => ({ label: `${String.fromCharCode(65 + i)}${reveal && i === qq.answerIndex ? ' (đúng)' : ''}`, value: n, display: String(n), highlight: reveal && i === qq.answerIndex }));
  if (qq.type === 'true_false') return dist.map((n, i) => ({ label: `${'abcdef'[i]}) chọn Đúng${reveal ? ` — đáp án ${qq.statements[i]!.correct ? 'Đúng' : 'Sai'}` : ''}`, value: n, display: String(n) }));
  return null;
}

function QuestionPanel({ d, q, onAct, tick, onScored }: { d: SessionDetail; q: SessionQuestion; onAct: (path: string) => Promise<void>; tick: number; onScored: () => Promise<void> }) {
  const [showAnswer, setShowAnswer] = useState(false);
  const isOpen = d.status === 'open';
  const dist = distributionItems(q, q.revealed || showAnswer);
  const pct = d.participants.length ? Math.round((q.stats.answered / d.participants.length) * 100) : 0;
  return (
    <section className="card space-y-4" aria-label={`Câu ${q.seq}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold">Câu {q.seq}/{d.questions.length}</h3>
        <QStatus q={q} />
        <Badge>{fmt(q.points)} điểm</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          {isOpen && !q.revealed && q.status !== 'open' && <button className="btn-accent" onClick={() => void onAct(`/questions/${q.id}/open`)}><Play className="h-4 w-4" /> {q.status === 'closed' ? 'Mở lại' : 'Mở câu hỏi'}</button>}
          {isOpen && q.status === 'open' && <button className="btn-ghost" onClick={() => void onAct(`/questions/${q.id}/close`)}><Lock className="h-4 w-4" /> Đóng nhận bài</button>}
          {isOpen && !q.revealed && q.status !== 'pending' && <button className="btn-primary" onClick={() => void onAct(`/questions/${q.id}/reveal`)}><CheckCircle2 className="h-4 w-4" /> Công bố đáp án</button>}
          <button className="btn-ghost" aria-pressed={showAnswer} onClick={() => setShowAnswer(!showAnswer)}><Eye className="h-4 w-4" /> {showAnswer ? 'Ẩn đáp án' : 'Xem đáp án (chỉ giáo viên)'}</button>
        </div>
      </div>
      <QuestionView q={q.question} showAnswer={showAnswer || q.revealed} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Đã nộp" value={`${q.stats.answered}/${d.participants.length}`} sub={`${pct}% học sinh`} testid="answered" />
        <Tile label="Trả lời đúng" value={q.question.type === 'essay' ? '—' : String(q.stats.correct)} sub={q.stats.answered && q.question.type !== 'essay' ? `${Math.round((q.stats.correct / q.stats.answered) * 100)}% bài nộp` : ' '} />
        <Tile label="Điểm trung bình" value={q.stats.avgScore === null ? '—' : fmt(q.stats.avgScore)} sub={q.stats.pendingManual ? `${q.stats.pendingManual} bài chờ chấm` : `trên ${fmt(q.points)} điểm`} />
      </div>
      {dist && q.stats.answered > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold">{q.question.type === 'mcq' ? 'Số học sinh chọn từng phương án' : 'Số học sinh chọn “Đúng” ở từng ý'}</h4>
          <BarList items={dist} max={Math.max(1, q.stats.answered)} ariaLabel="Phân bố câu trả lời" />
        </div>
      )}
      {q.stats.answered > 0 && <ResponsesTable sessionId={d.id} q={q} tick={tick} onScored={onScored} />}
    </section>
  );
}

function Tile({ label, value, sub, testid }: { label: string; value: string; sub: string; testid?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-navy-800">
      <div className="label">{label}</div>
      <div className="text-2xl font-bold tabular-nums" data-testid={testid}>{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}

function answerText(a: ResponseRow['answer']): string {
  switch (a.type) {
    case 'mcq': return String.fromCharCode(65 + a.choice);
    case 'true_false': return a.values.map((v, i) => `${'abcdef'[i]}:${v === null ? '–' : v ? 'Đ' : 'S'}`).join(' ');
    case 'short_answer':
    case 'essay': return a.text;
    case 'fill_blank': return a.blanks.map((b, i) => `(${i + 1}) ${b}`).join('; ');
    case 'matching':
      return a.map.map((v, i) => `${i + 1}–${v === null ? '?' : String.fromCharCode(65 + v)}`).join(' ');
  }
}

function ResponsesTable({ sessionId, q, tick, onScored }: { sessionId: string; q: SessionQuestion; tick: number; onScored: () => Promise<void> }) {
  const [rows, setRows] = useState<ResponseRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api<{ responses: ResponseRow[] }>('GET', `/api/live/sessions/${sessionId}/questions/${q.id}/responses`).then((r) => setRows(r.responses), (e: Error) => setErr(e.message)), [sessionId, q.id]);
  useEffect(() => {
    void load();
  }, [load, tick]);
  const essay = q.question.type === 'essay';
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold">{essay ? 'Bài làm tự luận — giáo viên chấm điểm' : 'Bài làm của học sinh'}</h4>
      {err && <Alert kind="error">{err}</Alert>}
      {!rows ? <Spinner /> : (
        <div className="max-h-96 overflow-y-auto">
          <table className="table">
            <thead><tr><th>Học sinh</th><th>Bài làm</th><th className="w-44">Điểm</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{r.displayName}</td>
                  <td className={essay ? 'whitespace-pre-wrap' : ''}>{answerText(r.answer)}</td>
                  <td><ScoreCell sessionId={sessionId} r={r} onSaved={async () => { await load(); await onScored(); }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ScoreCell({ sessionId, r, onSaved }: { sessionId: string; r: ResponseRow; onSaved: () => Promise<void> }) {
  const [v, setV] = useState(r.score === null ? '' : String(r.score));
  const [err, setErr] = useState<string | null>(null);
  const dirty = v !== (r.score === null ? '' : String(r.score));
  return (
    <form className="flex items-center gap-1" onSubmit={async (e) => {
      e.preventDefault();
      setErr(null);
      try {
        await api('PUT', `/api/live/sessions/${sessionId}/responses/${r.id}/score`, { score: Number(v.replace(',', '.')) });
        await onSaved();
      } catch (x) {
        setErr((x as Error).message);
      }
    }}>
      <input className={`input w-16 py-1 ${r.score === null ? 'border-amber-400' : ''}`} aria-label={`Điểm của ${r.displayName}`} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="?" />
      <span className="text-xs text-slate-500">/{fmt(r.maxScore)}</span>
      {dirty && v.trim() !== '' && <button className="btn-primary px-2 py-1 text-xs">Lưu</button>}
      {!dirty && r.gradedBy === 'teacher' && <Badge tone="navy">GV</Badge>}
      {!dirty && r.isCorrect === true && r.gradedBy === 'auto' && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Đúng" />}
      {err && <span className="text-xs text-red-600" role="alert">{err}</span>}
    </form>
  );
}

/** Màn hình chiếu cho cả lớp: mã + QR + câu hỏi hiện tại (không lộ đáp án trước khi công bố). */
function Projector({ d, q, qr, onClose }: { d: SessionDetail; q: SessionQuestion | null; qr: string | null; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  const live = q && (q.status !== 'pending' || q.revealed) ? q : null;
  const dist = useMemo(() => (live ? distributionItems(live, live.revealed) : null), [live]);
  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-label="Màn hình chiếu" className="fixed inset-0 z-50 flex flex-col bg-navy-950 p-8 text-white outline-none" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <button className="absolute right-4 top-4 rounded-lg bg-white/10 p-2 hover:bg-white/20" aria-label="Thoát màn hình chiếu" onClick={onClose}><X className="h-6 w-6" /></button>
      <div className="flex items-center gap-8">
        {qr && d.status === 'open' && <img src={qr} alt="Mã QR vào lớp" className="h-56 w-56 rounded-xl bg-white p-2" />}
        <div>
          <div className="text-2xl text-navy-100">{d.title}</div>
          {d.status === 'open' ? (
            <>
              <div className="mt-2 text-xl">Vào lớp tại <b className="text-gold-400">{d.joinUrl.replace(/\?code=\d+$/, '')}</b> · mã</div>
              <div className="font-mono text-8xl font-black tracking-[0.25em] text-gold-400">{d.joinCode}</div>
            </>
          ) : <div className="mt-2 text-3xl text-gold-400">Phiên học đã kết thúc</div>}
          <div className="mt-2 text-2xl"><Users className="mr-2 inline h-7 w-7" />{d.participants.length} học sinh đã vào</div>
        </div>
      </div>
      {live && (
        <div className="mt-8 min-h-0 flex-1 overflow-auto rounded-2xl bg-white p-8 text-3xl text-slate-900">
          <div className="mb-4 text-xl font-semibold text-navy-700">Câu {live.seq}/{d.questions.length} · đã nộp {live.stats.answered}/{d.participants.length}</div>
          <div className="text-[1.15em]"><MathText text={live.question.stem} /></div>
          {live.question.type === 'mcq' && (
            <ol className="mt-6 grid grid-cols-2 gap-4">
              {live.question.options.map((o, i) => (
                <li key={i} className={`rounded-xl border-4 p-4 ${live.revealed && i === (live.question as Extract<Question, { type: 'mcq' }>).answerIndex ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200'}`}>
                  <b>{String.fromCharCode(65 + i)}.</b> <MathText text={o} />
                </li>
              ))}
            </ol>
          )}
          {live.question.type === 'true_false' && (
            <ol className="mt-6 space-y-2">{live.question.statements.map((s, i) => <li key={i}><b>{'abcdef'[i]})</b> <MathText text={s.text} />{live.revealed && <b className={s.correct ? 'text-emerald-700' : 'text-red-700'}> — {s.correct ? 'Đúng' : 'Sai'}</b>}</li>)}</ol>
          )}
          {live.revealed && dist && <div className="mt-8"><BarList items={dist} max={Math.max(1, live.stats.answered)} ariaLabel="Phân bố câu trả lời" size="lg" /></div>}
          {live.revealed && live.question.type !== 'mcq' && live.question.type !== 'true_false' && (
            <div className="mt-6 rounded-xl bg-emerald-50 p-4 text-2xl">
              <b>Đáp án:</b> <MathText text={revealAnswer(live.question, live.rightOrder ?? undefined).text} />
              {live.question.type === 'matching' && (
                <ol className="mt-2 text-xl">{live.question.pairs.map((p, i) => <li key={i}>{i + 1}. <MathText text={p.left} /> → <MathText text={p.right} /></li>)}</ol>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
