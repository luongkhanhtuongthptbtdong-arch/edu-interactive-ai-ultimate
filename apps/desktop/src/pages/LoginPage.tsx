import { useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';
import type { PublicUser } from '@edu/shared';
import { edu, type AppInfo } from '../lib/bridge';
import { Alert, Spinner } from '../components/ui';
import { ServerSettings } from '../components/ServerSettings';

export function LoginPage({ info, onInfo, onLoggedIn, onChangeMode }: { info: AppInfo; onInfo: (i: AppInfo) => void; onLoggedIn: (u: PublicUser) => void; onChangeMode: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [fullName, setFullName] = useState('');
  const [school, setSchool] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showServer, setShowServer] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && password !== password2) return setError('Mật khẩu nhập lại không khớp.');
    setBusy(true);
    try {
      const r = mode === 'login' ? await edu().login(email, password) : await edu().register({ email, password, fullName, school: school || undefined });
      if (r.ok && r.data) onLoggedIn(r.data);
      else setError(r.error?.message ?? 'Không thành công');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full">
      <div className="hidden flex-1 flex-col justify-between bg-gradient-to-br from-navy-950 via-navy-900 to-navy-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gold-500 text-navy-950"><GraduationCap className="h-7 w-7" /></div>
          <div>
            <div className="text-xl font-extrabold tracking-wide">EDU INTERACTIVE</div>
            <div className="text-sm font-bold text-gold-400">AI ULTIMATE</div>
          </div>
        </div>
        <div>
          <h1 className="text-4xl font-bold leading-tight">Nền tảng AI tương tác<br />dành cho giáo viên phổ thông</h1>
          <p className="mt-4 max-w-md text-slate-300">Soạn giảng với AI, ngân hàng câu hỏi, lớp học tương tác trực tiếp, công cụ Toán học và xuất tài liệu — trong một ứng dụng.</p>
        </div>
        <div className="text-xs text-slate-400">Phiên bản {info.version}</div>
      </div>
      <div className="flex w-full max-w-xl flex-col justify-center overflow-y-auto p-10">
        <div role="tablist" className="mb-6 flex gap-1 rounded-lg bg-slate-200 p-1 dark:bg-navy-800">
          {(['login', 'register'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={`flex-1 rounded-md py-2 text-sm font-semibold ${mode === m ? 'bg-white shadow dark:bg-navy-950' : 'text-slate-500'}`} onClick={() => { setMode(m); setError(null); }}>
              {m === 'login' ? 'Đăng nhập' : 'Tạo tài khoản giáo viên'}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div><label className="label" htmlFor="fullName">Họ và tên</label><input id="fullName" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} /></div>
              <div><label className="label" htmlFor="school">Trường (không bắt buộc)</label><input id="school" className="input" value={school} onChange={(e) => setSchool(e.target.value)} /></div>
            </>
          )}
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></div>
          <div>
            <label className="label" htmlFor="password">Mật khẩu</label>
            <input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            {mode === 'register' && <p className="mt-1 text-xs text-slate-500">Tối thiểu 10 ký tự, gồm cả chữ và số.</p>}
          </div>
          {mode === 'register' && (
            <div><label className="label" htmlFor="password2">Nhập lại mật khẩu</label><input id="password2" type="password" className="input" value={password2} onChange={(e) => setPassword2(e.target.value)} required autoComplete="new-password" /></div>
          )}
          {error && <Alert kind="error">{error}</Alert>}
          <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
            {busy && <Spinner />} {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </form>
        <div className="mt-8 border-t border-slate-200 pt-4 dark:border-navy-800">
          <button className="text-sm font-semibold text-navy-700 hover:underline dark:text-gold-400" onClick={() => setShowServer((s) => !s)}>
            {showServer ? 'Ẩn cấu hình máy chủ' : `Máy chủ: ${info.serverUrl} (thay đổi)`}
          </button>
          {showServer && <div className="mt-3"><ServerSettings info={info} onInfo={onInfo} /></div>}
          <div className="mt-3">
            <button className="text-sm text-slate-500 hover:underline" onClick={onChangeMode}>Không có máy chủ? Dùng lớp học ngay trên máy này</button>
          </div>
          {!info.secureStorage && (
            <div className="mt-3"><Alert kind="warn">Hệ điều hành không hỗ trợ lưu trữ mã hóa: bạn sẽ phải đăng nhập lại mỗi lần mở ứng dụng.</Alert></div>
          )}
        </div>
      </div>
    </div>
  );
}
