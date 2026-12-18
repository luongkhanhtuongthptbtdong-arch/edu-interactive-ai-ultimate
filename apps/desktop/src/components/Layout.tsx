import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3, BookOpen, Calculator, FileDown, FileQuestion, GraduationCap, Home, KeyRound, LogOut, Moon, Package,
  Laptop, Presentation, Radio, ScanLine, Settings2, Sparkles, Sun, Users, Wifi, WifiOff,
} from 'lucide-react';
import { MODULES, type ModuleId } from '@edu/shared';
import { useApp } from '../lib/app-context';
import { Badge } from './ui';
import { daysLeft, planLabel } from '../lib/format';

export const MODULE_ICONS: Record<ModuleId, typeof Home> = {
  home: Home, 'lesson-ai': Sparkles, 'question-bank': FileQuestion, slides: Presentation, 'live-class': Radio,
  library: BookOpen, math: Calculator, scan: ScanLine, export: FileDown, scorm: Package, classes: Users,
  stats: BarChart3, 'ai-settings': Settings2, license: KeyRound,
};

/** Phân hệ đã hoạt động thực tế ở phiên bản hiện tại. */
export const IMPLEMENTED: ReadonlySet<ModuleId> = new Set(['home', 'license', 'ai-settings', 'lesson-ai', 'question-bank', 'library', 'math', 'scan', 'export', 'slides', 'live-class', 'classes', 'stats', 'scorm']);

export function Layout() {
  const { user, license, theme, toggleTheme, logout, info } = useApp();
  return (
    <div className="flex h-full">
      <aside className="flex w-72 shrink-0 flex-col bg-navy-900 text-slate-200">
        <div className="flex items-center gap-3 border-b border-navy-800 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-500 text-navy-950">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-wide text-white">EDU INTERACTIVE</div>
            <div className="text-xs font-semibold text-gold-400">AI ULTIMATE</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Phân hệ">
          {MODULES.map((m) => {
            const Icon = MODULE_ICONS[m.id];
            return (
              <NavLink
                key={m.id}
                to={m.path}
                end={m.path === '/'}
                className={({ isActive }) =>
                  `mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                    isActive ? 'bg-navy-700 font-semibold text-white' : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{m.title}</span>
                {!IMPLEMENTED.has(m.id) && <span className="rounded bg-navy-800 px-1.5 text-[10px] text-slate-400">GĐ{m.phase}</span>}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-navy-800 px-5 py-3 text-xs text-slate-400">v{info.version} · {info.deviceName}</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center gap-2 text-sm">
            {license.status === 'valid' ? (
              <>
                <Badge tone={license.payload.plan === 'trial' ? 'gold' : 'green'}>{planLabel[license.payload.plan]}</Badge>
                <span className="text-slate-500">còn {daysLeft(license.payload.licenseExpiresAt)} ngày</span>
                {info.mode === 'local' ? (
                  <span className="flex items-center gap-1 text-navy-700 dark:text-gold-400"><Laptop className="h-4 w-4" /> Lớp học trên máy này</span>
                ) : license.online ? (
                  <span className="flex items-center gap-1 text-emerald-600"><Wifi className="h-4 w-4" /> Trực tuyến</span>
                ) : (
                  <span className="flex items-center gap-1 text-amber-600"><WifiOff className="h-4 w-4" /> Ngoại tuyến</span>
                )}
              </>
            ) : user.role === 'super_admin' ? (
              <Badge tone="navy">Chủ sở hữu (Super Admin)</Badge>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            <button className="btn-ghost px-2 py-1.5" onClick={toggleTheme} aria-label="Đổi giao diện sáng/tối" title="Đổi giao diện sáng/tối">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="text-right text-sm leading-tight">
              <div className="font-semibold">{user.fullName}</div>
              <div className="text-xs text-slate-500">{info.mode === 'local' ? 'Tài khoản trên máy này' : user.email}</div>
            </div>
            {info.mode !== 'local' && (
              <button className="btn-ghost px-2 py-1.5" onClick={() => void logout()} title="Đăng xuất" aria-label="Đăng xuất">
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
