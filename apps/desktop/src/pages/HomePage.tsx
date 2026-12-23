import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, FileUp, PenTool, QrCode, Server, ShieldCheck, Sparkles } from 'lucide-react';
import { MODULES } from '@edu/shared';
import { useApp } from '../lib/app-context';
import { edu } from '../lib/bridge';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';
import { IMPLEMENTED, MODULE_ICONS } from '../components/Layout';
import { daysLeft, fmtDate, planLabel } from '../lib/format';

type Health = { ok: boolean; text: string } | null;
type Latest = { version: string; notes: string; url: string | null; required: boolean } | null;

export function HomePage() {
  const { user, license, info } = useApp();
  const [health, setHealth] = useState<Health>(null);
  const [latest, setLatest] = useState<Latest>(null);

  useEffect(() => {
    void edu().serverHealth().then((h) =>
      setHealth(h.ok ? { ok: true, text: `Máy chủ hoạt động (v${h.data?.version})` } : { ok: false, text: h.error?.message ?? 'Không kết nối được' }),
    );
    void edu().latestVersion().then((v) => {
      if (v.ok && v.data?.updateAvailable && v.data.latest)
        setLatest({ version: v.data.latest.version, notes: v.data.latest.release_notes, url: v.data.latest.download_url, required: v.data.updateRequired });
    });
  }, []);

  return (
    <div>
      <PageHeader title={`Xin chào, ${user.fullName}`} subtitle="Trang chủ EDU INTERACTIVE AI ULTIMATE" />
      {latest && (
        <div className="mb-4">
          <Alert kind={latest.required ? 'error' : 'info'}>
            <div className="flex items-center justify-between gap-3">
              <span>
                {latest.required ? 'Bắt buộc cập nhật' : 'Có phiên bản mới'}: <b>{latest.version}</b> (đang dùng {info.version}). {latest.notes}
              </span>
              {latest.url && (
                <button className="btn-ghost shrink-0" onClick={() => void edu().openExternal(latest.url!)}><Download className="h-4 w-4" /> Tải về</button>
              )}
            </div>
          </Alert>
        </div>
      )}
      <TeachHero />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <div className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-navy-700 dark:text-gold-400" /> Bản quyền</div>
          {license.status === 'valid' ? (
            <div className="space-y-1 text-sm">
              <div>Gói: <Badge tone={license.payload.plan === 'trial' ? 'gold' : 'green'}>{planLabel[license.payload.plan]}</Badge></div>
              <div>Hết hạn: <b>{fmtDate(license.payload.licenseExpiresAt)}</b> (còn {daysLeft(license.payload.licenseExpiresAt)} ngày)</div>
              <div>Dùng ngoại tuyến tới: {fmtDate(license.payload.leaseExpiresAt)}</div>
              <div className="text-slate-500">Xác thực gần nhất: {fmtDate(license.lastCheckAt)}</div>
            </div>
          ) : user.role === 'super_admin' ? (
            <p className="text-sm">Bạn là chủ sở hữu phần mềm. Vào <Link className="font-semibold text-navy-700 underline dark:text-gold-400" to="/license">Quản lý bản quyền</Link> để cấp mã.</p>
          ) : null}
        </div>
        <div className="card">
          <div className="mb-2 flex items-center gap-2 font-semibold"><Server className="h-5 w-5 text-navy-700 dark:text-gold-400" /> Kết nối</div>
          <div className="space-y-1 text-sm">
            <div className="truncate">Máy chủ: {info.serverUrl}</div>
            {health ? <Badge tone={health.ok ? 'green' : 'red'}>{health.text}</Badge> : <Spinner />}
            <div className="text-slate-500">Thiết bị: {info.deviceName} · ID {info.deviceId}</div>
          </div>
        </div>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-bold">Phân hệ</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {MODULES.filter((m) => m.id !== 'home').map((m) => {
          const Icon = MODULE_ICONS[m.id];
          const done = IMPLEMENTED.has(m.id);
          return (
            <Link key={m.id} to={m.path} className="card flex items-start gap-3 p-4 transition hover:border-navy-600 hover:shadow-md">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-navy-700 dark:text-gold-400" />
              <div className="min-w-0">
                <div className="text-sm font-semibold">{m.title}</div>
                <div className="mt-1">{done ? <Badge tone="green">Sẵn sàng</Badge> : <Badge>Giai đoạn {m.phase}</Badge>}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Lối vào chính kiểu ClassPoint AI: AI soạn bài trình chiếu, thiết kế slide, nhập PowerPoint, mở lớp bằng QR. */
function TeachHero() {
  const navigate = useNavigate();
  const [pick, setPick] = useState(false);
  const [decks, setDecks] = useState<{ id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!pick) return;
    setErr(null);
    void edu()
      .decks.list()
      .then((r) => (r.ok ? setDecks(r.data!) : setErr(r.error?.message ?? 'Không đọc được danh sách bài.')));
  }, [pick]);
  const slides = MODULES.find((m) => m.id === 'slides')!.path;
  const live = MODULES.find((m) => m.id === 'live-class')!.path;
  const Action = ({ icon: Icon, title, text, onClick, accent }: { icon: typeof QrCode; title: string; text: string; onClick: () => void; accent?: boolean }) => (
    <button onClick={onClick} className={`flex items-start gap-3 rounded-xl border p-4 text-left transition hover:shadow-md ${accent ? 'border-gold-400 bg-gold-50 hover:bg-gold-100 dark:bg-navy-800' : 'border-slate-200 bg-white hover:border-navy-600 dark:border-navy-700 dark:bg-navy-900'}`}>
      <Icon className={`mt-0.5 h-7 w-7 shrink-0 ${accent ? 'text-gold-600' : 'text-navy-700 dark:text-gold-400'}`} />
      <span><span className="block font-semibold">{title}</span><span className="mt-0.5 block text-xs text-slate-500">{text}</span></span>
    </button>
  );
  return (
    <div className="card mb-6 bg-gradient-to-br from-navy-900 to-navy-700 text-white dark:from-navy-900 dark:to-navy-800">
      <div className="mb-3">
        <div className="text-lg font-bold">Soạn giảng bằng AI – dạy tương tác bằng QR</div>
        <div className="text-sm text-slate-200">AI soạn slide kèm hoạt động; học sinh quét QR, nhận slide và trả lời ngay trên điện thoại.</div>
      </div>
      <div className="grid gap-3 text-navy-950 sm:grid-cols-2 xl:grid-cols-4 dark:text-white">
        <Action accent icon={Sparkles} title="AI soạn bài trình chiếu" text="Nhập chủ đề → slide + câu hỏi tương tác, đáp án được kiểm tra" onClick={() => navigate(`${slides}?new=ai`)} />
        <Action icon={PenTool} title="Thiết kế (kiểu PowerPoint)" text="Slide trống: hộp chữ, công thức, ảnh, hình, hoạt động" onClick={() => navigate(`${slides}?new=blank`)} />
        <Action icon={FileUp} title="Nhập PowerPoint / PDF" text="Dùng bài giảng có sẵn rồi chèn hoạt động tương tác" onClick={() => navigate(`${slides}?new=import`)} />
        <Action accent icon={QrCode} title="Mở lớp – QR" text="Chọn bài, mở lớp và hiện mã QR để học sinh vào" onClick={() => setPick(true)} />
      </div>
      {pick && (
        <Modal title="Mở lớp – chọn bài để dạy" onClose={() => setPick(false)}>
          {err && <Alert kind="error">{err}</Alert>}
          {!decks && !err ? (
            <Spinner />
          ) : decks && decks.length ? (
            <ul className="divide-y divide-slate-200 dark:divide-navy-800">
              {decks.map((d) => (
                <li key={d.id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1"><b className="block truncate">{d.title}</b><span className="text-xs text-slate-500">{d.subject} {d.grade ?? ''} · {d.slideCount} slide · {fmtDate(d.updatedAt)}</span></span>
                  <button className="btn-accent" onClick={() => navigate(`${slides}?teach=${encodeURIComponent(d.id)}`)}><QrCode className="h-4 w-4" /> Dạy – hiện QR</button>
                </li>
              ))}
            </ul>
          ) : (
            <Alert>Chưa có bài trình chiếu nào. Hãy dùng "AI soạn bài trình chiếu" hoặc "Thiết kế" trước.</Alert>
          )}
          <p className="mt-3 text-sm text-slate-500">Hoặc mở <Link className="underline" to={live}>Lớp học tương tác trực tiếp</Link> để dạy bằng bộ câu hỏi không cần slide.</p>
        </Modal>
      )}
    </div>
  );
}
