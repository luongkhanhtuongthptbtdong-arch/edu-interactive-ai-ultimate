/**
 * Biểu đồ thanh ngang một chuỗi (độ lớn): một màu, nhãn và giá trị bằng màu chữ, đầu thanh bo 4px,
 * khoảng cách giữa các thanh, chú thích khi rê chuột (title). Có bảng số liệu đi kèm ở nơi sử dụng.
 */
export interface BarItem { label: string; value: number; display: string; hint?: string; highlight?: boolean }

export function BarList({ items, max, ariaLabel, size = 'md' }: { items: BarItem[]; max?: number; ariaLabel: string; size?: 'md' | 'lg' }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  const h = size === 'lg' ? 'h-9' : 'h-5';
  return (
    <ul className="space-y-1.5" role="list" aria-label={ariaLabel}>
      {items.map((it, i) => (
        <li key={i} className={`grid grid-cols-[minmax(4rem,9rem)_1fr_minmax(4.5rem,max-content)] items-center gap-2 ${size === 'lg' ? 'text-xl' : 'text-sm'}`} title={it.hint ?? `${it.label}: ${it.display}`}>
          <span className={`truncate ${it.highlight ? 'font-bold' : ''}`}>{it.label}</span>
          <span className={`relative ${h} rounded bg-slate-100 dark:bg-navy-950`}>
            <span
              className={`absolute inset-y-0 left-0 rounded-r ${it.highlight ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-navy-600 dark:bg-gold-400'}`}
              style={{ width: `${m > 0 ? Math.max(0, Math.min(100, (it.value / m) * 100)) : 0}%`, minWidth: it.value > 0 ? 4 : 0 }}
            />
          </span>
          <span className="whitespace-nowrap text-right tabular-nums text-slate-700 dark:text-slate-200">{it.display}</span>
        </li>
      ))}
    </ul>
  );
}
