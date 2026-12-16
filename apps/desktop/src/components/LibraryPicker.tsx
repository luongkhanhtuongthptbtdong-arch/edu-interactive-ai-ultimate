import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { edu, local, type LibraryItem, type LibraryKind } from '../lib/bridge';
import { Alert, Modal, Spinner } from './ui';

/** Hộp thoại chọn một học liệu trong thư viện (lọc theo loại; có thể chỉ hiện mục đã có nội dung chữ). */
export function LibraryPicker({
  title,
  kind,
  requireText,
  onPick,
  onClose,
}: {
  title: string;
  kind?: LibraryKind;
  requireText?: boolean;
  onPick: (item: LibraryItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      local(edu().library.list({ q: q || undefined, kind }))
        .then((r) => setItems(requireText ? r.filter((x) => x.textChars > 0) : r))
        .catch((e: Error) => setErr(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q, kind, requireText]);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input className="input pl-9" placeholder="Tìm theo tên, thẻ, nội dung (không cần dấu)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm trong thư viện" autoFocus />
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">Không có học liệu phù hợp{requireText ? ' (cần có nội dung chữ)' : ''}. Thêm học liệu ở mục "Thư viện học liệu".</p>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-100 overflow-auto dark:divide-navy-800">
          {items.map((it) => (
            <li key={it.id}>
              <button className="w-full px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-navy-800" onClick={() => onPick(it)}>
                <div className="font-medium">{it.title}</div>
                <div className="text-xs text-slate-500">
                  {it.fileName}
                  {it.subject ? ` · ${it.subject}` : ''}
                  {it.grade ? ` · Lớp ${it.grade}` : ''}
                  {it.textChars ? ` · ${it.textChars.toLocaleString('vi-VN')} ký tự` : ''}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
