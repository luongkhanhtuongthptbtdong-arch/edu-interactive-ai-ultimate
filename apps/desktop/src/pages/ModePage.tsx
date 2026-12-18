import { useState } from 'react';
import { GraduationCap, Laptop, Server } from 'lucide-react';
import { edu, type AppInfo } from '../lib/bridge';
import { Alert, Spinner } from '../components/ui';

/** Màn hình đầu tiên: chọn cách dùng ứng dụng. */
export function ModePage({ info, onChosen }: { info: AppInfo; onChosen: (info: AppInfo) => void }) {
  const [name, setName] = useState(info.teacherName === 'Giáo viên' ? '' : info.teacherName);
  const [busy, setBusy] = useState<'local' | 'server' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (mode: 'local' | 'server') => {
    setBusy(mode);
    setError(null);
    try {
      const r = await edu().setMode(mode, name);
      if (r.ok && r.info) onChosen(r.info);
      else setError(r.message ?? 'Không đổi được chế độ.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-3xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold-500 text-navy-950"><GraduationCap className="h-7 w-7" /></div>
          <div>
            <h1 className="text-2xl font-bold">Chào mừng thầy/cô</h1>
            <p className="text-sm text-slate-500">Chọn cách dùng ứng dụng. Có thể đổi lại sau trong mục Bản quyền.</p>
          </div>
        </div>

        <section className="card space-y-4 border-2 border-gold-500" data-testid="mode-local">
          <div className="flex items-start gap-3">
            <Laptop className="mt-1 h-7 w-7 shrink-0 text-navy-700 dark:text-gold-400" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold">Dùng ngay trên máy này <span className="ml-1 rounded bg-gold-500 px-2 py-0.5 text-xs text-navy-950">Khuyên dùng</span></h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
                <li>Không cần thuê máy chủ hay đăng ký dịch vụ nào.</li>
                <li>Học sinh dùng điện thoại <b>bắt cùng Wi-Fi với laptop</b> (hoặc điểm phát Wi-Fi từ điện thoại của thầy/cô), quét mã QR trên màn chiếu là vào làm bài.</li>
                <li>Laptop cần bật trong suốt giờ học. Cần mã kích hoạt do chủ sở hữu phần mềm cấp.</li>
              </ul>
              <div className="max-w-sm">
                <label className="label" htmlFor="teacher-name">Tên hiển thị của thầy/cô</label>
                <input id="teacher-name" className="input" placeholder="Ví dụ: Cô Nguyễn Lan" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
              </div>
              <button className="btn-primary" disabled={!!busy} onClick={() => void choose('local')}>{busy === 'local' && <Spinner />} Dùng trên máy này</button>
            </div>
          </div>
        </section>

        <section className="card space-y-3" data-testid="mode-server">
          <div className="flex items-start gap-3">
            <Server className="mt-1 h-7 w-7 shrink-0 text-slate-500" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold">Kết nối máy chủ của trường</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Dành cho trường/tổ chức đã cài máy chủ EDU INTERACTIVE (có tên miền HTTPS). Học sinh vào lớp từ bất kỳ mạng nào; bản quyền quản lý tập trung; có PowerPoint Add-in.
              </p>
              <button className="btn-ghost border border-slate-300 dark:border-navy-700" disabled={!!busy} onClick={() => void choose('server')}>{busy === 'server' && <Spinner />} Dùng máy chủ của trường</button>
            </div>
          </div>
        </section>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </div>
  );
}
