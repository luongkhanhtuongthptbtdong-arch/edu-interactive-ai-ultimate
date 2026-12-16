import { useState } from 'react';
import { FileText, X } from 'lucide-react';
import { edu, local, type ExtractedDoc } from '../lib/bridge';
import { Alert, Spinner } from './ui';

/** Chọn tài liệu nguồn (PDF/DOCX/PPTX/TXT); văn bản được trích ngay trên máy, chỉ phần chữ được gửi cho AI. */
export function SourceDocPicker({ value, onChange }: { value: ExtractedDoc | null; onChange: (d: ExtractedDoc | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pick = async () => {
    setBusy(true);
    setErr(null);
    try {
      const d = await local(edu().pickAndExtractDocument());
      if (d) onChange(d);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="label">Tài liệu nguồn (không bắt buộc)</div>
      {value ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-navy-700">
          <FileText className="h-4 w-4 shrink-0" />
          <span className="flex-1 truncate">{value.fileName} · {value.pages ? `${value.pages} trang · ` : ''}{value.chars.toLocaleString('vi-VN')} ký tự{value.truncated ? ' (đã cắt bớt)' : ''}</span>
          <button className="btn-ghost px-2 py-1" onClick={() => onChange(null)} aria-label="Bỏ tài liệu"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <button type="button" className="btn-ghost w-full" onClick={() => void pick()} disabled={busy}>{busy ? <Spinner /> : <FileText className="h-4 w-4" />} Chọn PDF / DOCX / PPTX / TXT</button>
      )}
      {value?.warning && <Alert kind="warn">{value.warning}</Alert>}
      {value?.truncated && <Alert kind="info">Tài liệu dài: chỉ 60.000 ký tự đầu được dùng làm ngữ cảnh.</Alert>}
      {err && <Alert kind="error">{err}</Alert>}
    </div>
  );
}
