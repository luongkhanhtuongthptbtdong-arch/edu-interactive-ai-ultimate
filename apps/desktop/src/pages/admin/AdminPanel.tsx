import { useState } from 'react';
import { LicensesAdmin } from './LicensesAdmin';
import { UsersAdmin } from './UsersAdmin';
import { LogsAdmin } from './LogsAdmin';
import { VersionsAdmin } from './VersionsAdmin';
import { StatusAdmin } from './StatusAdmin';

const TABS = [
  { id: 'licenses', label: 'Mã bản quyền', el: <LicensesAdmin /> },
  { id: 'users', label: 'Người dùng', el: <UsersAdmin /> },
  { id: 'logs', label: 'Nhật ký', el: <LogsAdmin /> },
  { id: 'versions', label: 'Phiên bản phần mềm', el: <VersionsAdmin /> },
  { id: 'status', label: 'Trạng thái máy chủ', el: <StatusAdmin /> },
] as const;

export function AdminPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('licenses');
  return (
    <div>
      <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-slate-200 dark:border-navy-800">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === t.id ? 'border-gold-500 text-navy-900 dark:text-white' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {TABS.find((t) => t.id === tab)!.el}
    </div>
  );
}
