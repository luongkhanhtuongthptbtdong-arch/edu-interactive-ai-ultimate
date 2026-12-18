import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { MODULES, type PublicUser } from '@edu/shared';
import { edu, type AppInfo, type LicenseState } from './lib/bridge';
import { AppContext } from './lib/app-context';
import { IMPLEMENTED, Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { ActivationPage } from './pages/ActivationPage';
import { HomePage } from './pages/HomePage';
import { LicensePage } from './pages/LicensePage';
import { PlannedModulePage } from './pages/PlannedModulePage';
import { AiSettingsPage } from './pages/AiSettingsPage';
import { LessonAiPage } from './pages/LessonAiPage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { LibraryPage } from './pages/LibraryPage';
import { MathToolsPage } from './pages/MathToolsPage';
import { ScormPage } from './pages/ScormPage';
import { ExportPage } from './pages/ExportPage';
import { SlidesPage } from './pages/SlidesPage';
import { LiveClassPage } from './pages/LiveClassPage';
import { ClassesPage } from './pages/ClassesPage';
import { StatsPage } from './pages/StatsPage';
import { ScanPage } from './pages/ScanPage';
import { ModePage } from './pages/ModePage';
import { LocalActivationPage } from './pages/LocalActivationPage';
import { OwnerToolsPage } from './pages/OwnerToolsPage';
import { Alert } from './components/ui';

export function App() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [license, setLicense] = useState<LicenseState | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [bootError, setBootError] = useState<string | null>(null);
  const [choosingMode, setChoosingMode] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localTry, setLocalTry] = useState(0);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    (async () => {
      try {
        const b = edu();
        const [s, i, l, t] = await Promise.all([b.session(), b.appInfo(), b.licenseState(), b.getPref<string>('theme')]);
        // Chế độ trên máy này: luôn khởi động máy chủ lớp học trước rồi mới đăng nhập (xem useEffect bên dưới).
        setUser(i.mode !== 'local' && (s.hasSession || l.status === 'valid') ? s.user : null);
        setInfo(i);
        setLicense(l);
        setTheme(t === 'dark' ? 'dark' : 'light');
      } catch (e) {
        setBootError((e as Error).message);
      } finally {
        setReady(true);
      }
    })();
    try {
      const off1 = edu().onSessionChanged((u) => setUser(u));
      const off2 = edu().onLicenseChanged((s) => setLicense(s));
      return () => {
        off1();
        off2();
      };
    } catch {
      return undefined;
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const n = t === 'dark' ? 'light' : 'dark';
      void edu().setPref('theme', n);
      return n;
    });
  }, []);

  const logout = useCallback(async () => {
    await edu().logout();
    setUser(null);
  }, []);

  const isLocal = info?.mode === 'local';
  const localLicensed = isLocal && license?.status === 'valid';
  // Chế độ trên máy này: có mã kích hoạt hợp lệ => tự khởi động máy chủ lớp học và đăng nhập tài khoản của máy.
  useEffect(() => {
    if (!localLicensed || user) return;
    let cancelled = false;
    setLocalError(null);
    void edu().localClass.start().then((r) => {
      if (cancelled) return;
      if (r.ok) setUser(r.data.user);
      else setLocalError(r.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [localLicensed, user, localTry]);

  const changeMode = useCallback(() => setChoosingMode(true), []);
  const onModeChosen = useCallback(async (i: AppInfo) => {
    setInfo(i);
    setUser(null);
    setChoosingMode(false);
    setLicense(await edu().licenseState());
    window.location.hash = '#/';
  }, []);

  if (bootError) return <div className="p-8 text-red-600">{bootError}</div>;
  if (!ready || !info || !license)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-8 w-8 text-navy-700" />
      </div>
    );

  if (!info.mode || choosingMode) return <ModePage info={info} onChosen={(i) => void onModeChosen(i)} />;

  if (isLocal && license.status !== 'valid')
    return <LocalActivationPage info={info} license={license} onLicense={setLicense} onChangeMode={changeMode} />;

  if (isLocal && !user)
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card w-full max-w-lg space-y-3">
          {localError ? (
            <>
              <Alert kind="error">Không khởi động được lớp học trên máy này: {localError}</Alert>
              <button className="btn-primary" onClick={() => setLocalTry((n) => n + 1)}>Thử lại</button>
            </>
          ) : (
            <div className="flex items-center gap-3"><Spinner className="h-6 w-6 text-navy-700" /> Đang khởi động lớp học trên máy này…</div>
          )}
        </div>
      </div>
    );

  if (!user)
    return (
      <LoginPage
        onChangeMode={changeMode}
        info={info}
        onInfo={setInfo}
        onLoggedIn={(u) => {
          window.location.hash = '#/';
          setUser(u);
        }}
      />
    );

  // Super Admin (chủ sở hữu) không cần mã bản quyền. Giáo viên phải có lease hợp lệ.
  if (!isLocal && user.role !== 'super_admin' && license.status !== 'valid')
    return <ActivationPage user={user} license={license} onLicense={setLicense} onLogout={logout} />;

  return (
    <AppContext.Provider value={{ user, info, license, setLicense, theme, toggleTheme, logout, changeMode }}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="/license" element={<LicensePage />} />
          <Route path="/ai-settings" element={<AiSettingsPage />} />
          <Route path="/lesson-ai" element={<LessonAiPage />} />
          <Route path="/question-bank" element={<QuestionBankPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/math" element={<MathToolsPage />} />
          <Route path="/scorm" element={<ScormPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/export" element={<ExportPage />} />
          <Route path="/slides" element={<SlidesPage />} />
          <Route path="/live-class" element={<LiveClassPage />} />
          <Route path="/classes" element={<ClassesPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/owner-tools" element={<OwnerToolsPage />} />
          {MODULES.filter((m) => !IMPLEMENTED.has(m.id)).map((m) => (
            <Route key={m.id} path={m.path} element={<PlannedModulePage moduleId={m.id} />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AppContext.Provider>
  );
}
