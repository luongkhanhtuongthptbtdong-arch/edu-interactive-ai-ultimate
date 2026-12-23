import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3, CheckCircle2, ChevronLeft, ChevronRight, LogOut, Play, QrCode, Smartphone, Square, Users, X,
} from 'lucide-react';
import { isSurvey, liveItemSchema, type LiveItem } from '@edu/ai-engine';
import { isInteractiveSlide, slideImageIds, studentSafeSlide, type Deck, type Slide } from '@edu/document-export';
import { api, edu, local } from '../lib/bridge';
import type { ClassInfo, SessionDetail } from '../lib/live-types';
import { useQr } from '../lib/use-qr';
import { useApp } from '../lib/app-context';
import { SlideView } from './SlideView';
import { ActivityResults } from './ActivityResults';
import { LocalClassPanel } from './LocalClassPanel';
import { MathText } from './MathText';
import { Spinner } from './ui';

/** Hoạt động học sinh trả lời của một slide (slide trắc nghiệm cũ được chuyển thành câu trắc nghiệm). */
export function slideItem(s: Slide): LiveItem | null {
  if (s.layout === 'quiz' && s.quiz)
    return { type: 'mcq', level: 'nhan_biet', stem: s.quiz.question, explanation: '', options: s.quiz.options, answerIndex: s.quiz.answerIndex };
  if (s.layout === 'activity' && s.activity) return s.activity;
  return null;
}

/** Lỗi của các slide hoạt động (để báo trước khi mở lớp). */
export function activityProblems(deck: Deck): string[] {
  const out: string[] = [];
  deck.slides.forEach((s, i) => {
    if (s.layout === 'activity' && !s.activity) out.push(`Slide ${i + 1}: chưa chọn hoạt động.`);
    const it = slideItem(s);
    if (!it) return;
    const r = liveItemSchema.safeParse(it);
    if (!r.success) out.push(`Slide ${i + 1}: ${r.error.issues[0]?.message ?? 'hoạt động chưa hợp lệ'} (${r.error.issues[0]?.path.join('.') || 'nội dung'}).`);
  });
  return out;
}

type Panel = 'none' | 'qr' | 'results' | 'start' | 'end';
const imageKeys = (deck: Deck) => [...new Set(deck.slides.flatMap((s) => slideImageIds(s)))];

/**
 * Trình chiếu kèm lớp học (kiểu ClassPoint): chiếu toàn màn hình; bấm "Mở lớp" để hiện mã QR, học sinh quét bằng điện thoại
 * nhận slide đang chiếu và trả lời các slide hoạt động; kết quả (biểu đồ, đám mây từ, câu trả lời) chiếu ngay lên màn hình.
 * Phím: ←/→ chuyển slide · Q mã QR · R kết quả · B bắt đầu/dừng hoạt động · A công bố đáp án · Esc thoát.
 */
export function ClassPresenter({ deck, start, onClose, openClass = false }: {
  deck: Deck;
  start: number;
  onClose: (index: number) => void;
  /** Mở lớp (chế độ tự do) và hiện mã QR ngay khi bắt đầu trình chiếu. */
  openClass?: boolean;
}) {
  const { info } = useApp();
  const [i, setI] = useState(start);
  const [localReveal, setLocalReveal] = useState(false);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [showNames, setShowNames] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const s = deck.slides[i]!;
  const sq = session?.questions.find((q) => q.slideIndex === i) ?? null;
  const qr = useQr(session?.status === 'open' ? session.joinUrl : null);
  const open = session?.status === 'open';

  useEffect(() => {
    box.current?.focus();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  // ---- Đồng bộ phiên theo thời gian thực ----
  const loading = useRef(false);
  const again = useRef(false);
  const load = useCallback(async (id: string) => {
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        again.current = false;
        setSession(await api<SessionDetail>('GET', `/api/live/sessions/${id}`));
      } while (again.current);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      loading.current = false;
    }
  }, []);
  const sid = session?.id ?? null;
  useEffect(() => {
    if (!sid) return;
    void edu().live.watch(sid);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = edu().live.onEvent((e) => {
      if (e.sessionId !== sid || timer) return;
      // Gộp sự kiện dồn dập (cả lớp gửi cùng lúc) thành tối đa ~3 lần tải lại mỗi giây.
      timer = setTimeout(() => {
        timer = null;
        void load(sid);
        setTick((t) => t + 1);
      }, 300);
    });
    // Dự phòng khi mất WebSocket
    const poll = setInterval(() => void load(sid), 5000);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      off();
      void edu().live.watch(null);
    };
  }, [sid, load]);

  // Điện thoại học sinh theo slide đang chiếu.
  useEffect(() => {
    if (!sid || !open) return;
    const t = setTimeout(() => {
      api('POST', `/api/live/sessions/${sid}/slide`, { index: i }).catch((e: Error) => setMsg(`Không đồng bộ được slide: ${e.message}`));
    }, 120);
    return () => clearTimeout(t);
  }, [sid, open, i]);

  const go = (j: number) => {
    if (j < 0 || j >= deck.slides.length) return;
    setI(j);
    setLocalReveal(false);
    if (panel === 'results') setPanel('none');
  };
  const next = () => {
    // Chưa mở lớp: slide câu hỏi hiện đáp án trước khi sang slide (như trình chiếu thường).
    if (!session && isInteractiveSlide(s) && !localReveal) return setLocalReveal(true);
    go(i + 1);
  };

  const act = async (action: 'open' | 'close' | 'reveal') => {
    if (!session || !sq) return;
    setBusy(action);
    setMsg(null);
    try {
      setSession(await api<SessionDetail>('POST', `/api/live/sessions/${session.id}/questions/${sq.id}/${action}`));
      if (action === 'reveal' || action === 'close') setPanel('results');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const startClass = async (mode: 'open' | 'roster', classId: string | null) => {
    const problems = activityProblems(deck);
    if (problems.length) return setMsg(`Cần sửa trước khi mở lớp: ${problems.slice(0, 3).join(' ')}`);
    setBusy('start');
    setMsg(null);
    try {
      const questions = deck.slides.flatMap((sl, idx) => {
        const it = slideItem(sl);
        return it ? [{ question: it, slideIndex: idx }] : [];
      });
      const r = await api<SessionDetail>('POST', '/api/live/sessions', {
        title: deck.title, mode, classId, questions,
        // Chỉ gửi bản slide đã làm sạch (không ghi chú, không đáp án); máy chủ làm sạch lại lần nữa.
        deck: { theme: deck.theme, slides: deck.slides.map(studentSafeSlide) },
      });
      setSession(r);
      setPanel('qr');
      await api('POST', `/api/live/sessions/${r.id}/slide`, { index: i }).catch(() => undefined);
      // Ảnh của slide (ảnh thư viện, trang PDF) gửi lên để điện thoại tải về.
      const keys = imageKeys(deck);
      let done = 0;
      let failed = 0;
      setUpload({ done, total: keys.length, failed });
      for (const key of keys) {
        try {
          const url = await local(edu().decks.image(key));
          const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(url);
          if (!m) throw new Error('Ảnh không hợp lệ');
          await api('PUT', `/api/live/sessions/${r.id}/assets/${encodeURIComponent(key)}`, { mime: m[1], data: m[2] });
        } catch {
          failed++;
        }
        done++;
        setUpload({ done, total: keys.length, failed });
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const autoOpened = useRef(false);
  useEffect(() => {
    if (!openClass || autoOpened.current) return;
    autoOpened.current = true;
    void startClass('open', null);
  }, [openClass]);

  const endClass = async () => {
    if (!session) return onClose(i);
    setBusy('end');
    try {
      await api('POST', `/api/live/sessions/${session.id}/end`);
      onClose(i);
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(null);
    }
  };
  const exit = () => {
    if (panel !== 'none') return setPanel('none');
    if (open) return setPanel('end');
    onClose(i);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') return exit();
    if (panel === 'start' || panel === 'end') return;
    const k = e.key.toLowerCase();
    if (['arrowright', 'pagedown', ' ', 'enter', 'arrowdown'].includes(k)) {
      e.preventDefault();
      next();
    } else if (['arrowleft', 'pageup', 'arrowup', 'backspace'].includes(k)) {
      e.preventDefault();
      go(i - 1);
    } else if (k === 'home') go(0);
    else if (k === 'end') go(deck.slides.length - 1);
    else if (k === 'q' && session) setPanel(panel === 'qr' ? 'none' : 'qr');
    else if (k === 'r' && sq) setPanel(panel === 'results' ? 'none' : 'results');
    else if (k === 'b' && sq && open && !sq.revealed) void act(sq.status === 'open' ? 'close' : 'open');
    else if (k === 'a' && sq && open && !isSurvey(sq.question) && sq.status !== 'pending' && !sq.revealed) void act('reveal');
  };

  // Nghe phím ở cửa sổ (không chỉ khung trình chiếu): khi một bảng (QR, kết quả) đóng lại,
  // tiêu điểm rơi về <body> — phím mũi tên vẫn phải chuyển slide.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const w = Math.min(size.w, (size.h * 16) / 9);
  const revealed = localReveal || !!sq?.revealed;
  const participants = session?.participants.length ?? 0;
  const online = session?.participants.filter((p) => p.online).length ?? 0;

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-label="Trình chiếu" className="fixed inset-0 z-50 flex items-center justify-center bg-black outline-none">
      <div onClick={next} className="cursor-pointer">
        <SlideView slide={s} theme={deck.theme} width={w} number={s.layout === 'picture' ? undefined : i + 1} total={deck.slides.length} reveal={revealed} />
      </div>

      {/* Trạng thái nhận câu trả lời của slide hoạt động */}
      {sq && open && sq.status === 'open' && panel !== 'results' && (
        <button className="absolute right-4 top-4 flex items-center gap-2 rounded-2xl bg-emerald-600 px-4 py-2 text-lg font-semibold text-white shadow-lg" onClick={() => setPanel('results')} data-testid="live-count">
          <span className="h-3 w-3 animate-pulse rounded-full bg-white" /> Đang nhận câu trả lời · {sq.stats.answered}/{participants}
        </button>
      )}

      {/* Mã QR vào lớp */}
      {panel === 'qr' && session && (
        <div className="absolute inset-0 flex items-center justify-center bg-navy-950/90 p-6" onClick={() => setPanel('none')}>
          <div className="flex max-w-5xl flex-wrap items-center justify-center gap-10 text-white" onClick={(e) => e.stopPropagation()}>
            {qr && <img src={qr} alt={`Mã QR vào lớp: ${session.joinUrl}`} className="h-[min(60vh,28rem)] w-[min(60vh,28rem)] rounded-2xl bg-white p-3" />}
            <div className="space-y-3">
              <div className="text-2xl text-navy-100">Quét mã QR bằng camera điện thoại, hoặc mở</div>
              <div className="font-mono text-3xl font-bold text-gold-400" data-testid="join-url">{session.joinUrl.replace(/\?code=\d+$/, '')}</div>
              <div className="text-2xl text-navy-100">và nhập mã</div>
              <div className="font-mono text-8xl font-black tracking-[0.2em] text-gold-400" data-testid="join-code">{session.joinCode}</div>
              <div className="text-2xl"><Users className="mr-2 inline h-7 w-7" /><b data-testid="joined-count">{participants}</b> học sinh đã vào</div>
              {upload && upload.done < upload.total && <div className="text-lg text-navy-100">Đang gửi ảnh slide cho điện thoại: {upload.done}/{upload.total}…</div>}
              {upload && upload.failed > 0 && <div className="text-lg text-amber-300">{upload.failed} ảnh không gửi được — điện thoại sẽ hiện “Không tải được ảnh” ở các slide đó.</div>}
              <button className="btn-accent text-lg" onClick={() => setPanel('none')}>Bắt đầu trình chiếu →</button>
            </div>
          </div>
        </div>
      )}

      {/* Kết quả hoạt động */}
      {panel === 'results' && session && sq && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-6" onClick={() => setPanel('none')}>
          <div className="max-h-full w-full max-w-6xl overflow-auto rounded-3xl bg-white p-8 text-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()} role="region" aria-label="Kết quả hoạt động">
            <div className="mb-4 flex items-start gap-4">
              <div className="min-w-0 flex-1 text-3xl font-bold"><MathText text={sq.question.stem} /></div>
              <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} /> Hiện tên</label>
              <button className="rounded-lg p-2 hover:bg-slate-100" aria-label="Đóng kết quả" onClick={() => setPanel('none')}><X className="h-6 w-6" /></button>
            </div>
            <ActivityResults sessionId={session.id} q={sq} participants={participants} tick={tick} size="lg" showNames={showNames} revealed={sq.revealed} onChanged={() => void load(session.id)} />
          </div>
        </div>
      )}

      {/* Mở lớp */}
      {panel === 'start' && <StartClass busy={busy === 'start'} local={info.mode === 'local'} count={deck.slides.filter(isInteractiveSlide).length} onCancel={() => setPanel('none')} onStart={startClass} />}

      {/* Thoát khi lớp đang mở */}
      {panel === 'end' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70" onClick={() => setPanel('none')}>
          <div className="w-[32rem] space-y-3 rounded-2xl bg-white p-6 text-slate-900" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-label="Thoát trình chiếu">
            <h2 className="text-xl font-bold">Thoát trình chiếu?</h2>
            <p className="text-sm text-slate-600">Lớp học vẫn đang mở ({participants} học sinh). Kết thúc lớp để học sinh xem tổng điểm; hoặc giữ lớp mở và tiếp tục trong mục “Lớp học trực tiếp”.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-danger" disabled={busy === 'end'} onClick={() => void endClass()}>{busy === 'end' ? <Spinner /> : <Square className="h-4 w-4" />} Kết thúc lớp và thoát</button>
              <button className="btn-ghost" onClick={() => onClose(i)}>Giữ lớp mở, thoát</button>
              <button className="btn-ghost" onClick={() => setPanel('none')}>Tiếp tục trình chiếu</button>
            </div>
          </div>
        </div>
      )}

      {msg && (
        <div className="absolute left-1/2 top-4 flex max-w-3xl -translate-x-1/2 items-start gap-2 rounded-xl bg-red-600 px-4 py-2 text-white shadow-lg" role="alert">
          <span>{msg}</span><button aria-label="Đóng thông báo" onClick={() => setMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Thanh công cụ */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-navy-950/85 px-2 py-1.5 text-sm text-white opacity-40 shadow-lg transition hover:opacity-100 focus-within:opacity-100" role="toolbar" aria-label="Điều khiển trình chiếu">
        <ToolBtn label="Slide trước (←)" onClick={() => go(i - 1)} disabled={i === 0}><ChevronLeft className="h-5 w-5" /></ToolBtn>
        <span className="px-1 tabular-nums" data-testid="slide-number">{i + 1}/{deck.slides.length}</span>
        <ToolBtn label="Slide sau (→)" onClick={() => go(i + 1)} disabled={i === deck.slides.length - 1}><ChevronRight className="h-5 w-5" /></ToolBtn>
        <span className="mx-1 h-6 w-px bg-white/20" />
        {!session ? (
          <ToolBtn label="Mở lớp cho học sinh (QR)" onClick={() => setPanel('start')} text="Mở lớp"><Smartphone className="h-5 w-5" /></ToolBtn>
        ) : (
          <>
            <ToolBtn label="Mã QR vào lớp (Q)" onClick={() => setPanel(panel === 'qr' ? 'none' : 'qr')} text={open ? `${session.joinCode} · ${participants} HS` : 'Lớp đã kết thúc'}>
              <QrCode className="h-5 w-5" />
            </ToolBtn>
            {open && online < participants && <span className="text-xs text-white/60" title="Đang kết nối">{online} kết nối</span>}
          </>
        )}
        {sq && open && (
          <>
            <span className="mx-1 h-6 w-px bg-white/20" />
            {!sq.revealed && (sq.status === 'open' ? (
              <ToolBtn label="Dừng nhận câu trả lời (B)" onClick={() => void act('close')} disabled={!!busy} text="Dừng"><Square className="h-5 w-5" /></ToolBtn>
            ) : (
              <ToolBtn label="Bắt đầu hoạt động — học sinh trả lời trên điện thoại (B)" onClick={() => void act('open')} disabled={!!busy} text={sq.status === 'closed' ? 'Mở lại' : 'Bắt đầu'} accent>
                <Play className="h-5 w-5" />
              </ToolBtn>
            ))}
            <ToolBtn label="Kết quả (R)" onClick={() => setPanel(panel === 'results' ? 'none' : 'results')} text={`${sq.stats.answered}/${participants}`}><BarChart3 className="h-5 w-5" /></ToolBtn>
            {!isSurvey(sq.question) && !sq.revealed && sq.status !== 'pending' && (
              <ToolBtn label="Công bố đáp án (A)" onClick={() => void act('reveal')} disabled={!!busy} text="Đáp án"><CheckCircle2 className="h-5 w-5" /></ToolBtn>
            )}
          </>
        )}
        {session && open && (
          <>
            <span className="mx-1 h-6 w-px bg-white/20" />
            <ToolBtn label="Kết thúc lớp học" onClick={() => setPanel('end')}><Square className="h-4 w-4 text-red-300" /></ToolBtn>
          </>
        )}
        <span className="mx-1 h-6 w-px bg-white/20" />
        <ToolBtn label="Thoát trình chiếu (Esc)" onClick={exit}><LogOut className="h-5 w-5" /></ToolBtn>
      </div>
      {info.mode === 'local' && panel === 'qr' && (
        <details className="absolute bottom-16 left-4 max-w-md rounded-xl bg-white p-3 text-sm text-slate-900" onClick={(e) => e.stopPropagation()}>
          <summary className="cursor-pointer font-semibold">Điện thoại không vào được?</summary>
          <div className="mt-2"><LocalClassPanel onChanged={() => sid && void load(sid)} /></div>
        </details>
      )}
    </div>
  );
}

function ToolBtn({ label, onClick, disabled, children, text, accent }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode; text?: string; accent?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-semibold disabled:opacity-30 ${accent ? 'bg-gold-500 text-navy-950 hover:bg-gold-400' : 'hover:bg-white/15'}`}>
      {children}
      {text && <span>{text}</span>}
    </button>
  );
}

/** Hộp mở lớp: học sinh nhập tên (tự do) hoặc vào theo danh sách lớp (mã học sinh). */
function StartClass({ busy, local, count, onStart, onCancel }: { busy: boolean; local: boolean; count: number; onStart: (mode: 'open' | 'roster', classId: string | null) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<'open' | 'roster'>('open');
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [classId, setClassId] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ classes: ClassInfo[] }>('GET', '/api/classes').then(
      (r) => {
        const a = r.classes.filter((c) => !c.archived);
        setClasses(a);
        if (a[0]) setClassId(a[0].id);
      },
      (e: Error) => setErr(e.message),
    );
  }, []);
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/70" onClick={onCancel}>
      <div className="w-[36rem] space-y-4 rounded-2xl bg-white p-6 text-slate-900" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Mở lớp cho học sinh">
        <h2 className="text-xl font-bold">Mở lớp cho học sinh</h2>
        <p className="text-sm text-slate-600">
          Học sinh quét mã QR {local ? '(điện thoại dùng chung Wi-Fi với máy này)' : ''} để xem slide đang chiếu trên điện thoại
          {count ? ` và trả lời ${count} slide hoạt động` : ''}. Có thể mở lớp bất cứ lúc nào trong khi trình chiếu.
        </p>
        <fieldset className="space-y-2">
          <label className="flex items-center gap-2"><input type="radio" name="cm" checked={mode === 'open'} onChange={() => setMode('open')} /> Học sinh tự nhập họ tên</label>
          <label className="flex items-center gap-2"><input type="radio" name="cm" checked={mode === 'roster'} disabled={!classes?.length} onChange={() => setMode('roster')} /> Theo danh sách lớp (học sinh nhập mã học sinh — điểm lưu theo từng em)</label>
          {mode === 'roster' && classes && (
            <select className="input" aria-label="Lớp" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.studentCount} HS)</option>)}
            </select>
          )}
          {classes && !classes.length && <p className="text-xs text-slate-500">Chưa có lớp nào — tạo lớp và danh sách học sinh trong mục “Lớp học & học sinh” để dùng chế độ theo danh sách.</p>}
        </fieldset>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          <button className="btn-accent" disabled={busy || (mode === 'roster' && !classId)} onClick={() => onStart(mode, mode === 'roster' ? classId : null)}>
            {busy ? <Spinner /> : <Smartphone className="h-4 w-4" />} Mở lớp và hiện mã QR
          </button>
          <button className="btn-ghost" onClick={onCancel}>Hủy</button>
        </div>
      </div>
    </div>
  );
}
