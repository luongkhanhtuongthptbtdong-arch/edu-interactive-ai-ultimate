export const fmtDate = (v: string | Date | null | undefined) =>
  v ? new Date(v).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const fmtDay = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString('vi-VN') : '—');
export const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));
export const planLabel: Record<string, string> = { trial: 'Dùng thử', standard: 'Tiêu chuẩn', pro: 'Chuyên nghiệp' };
export const statusLabel: Record<string, string> = {
  active: 'Hoạt động', suspended: 'Tạm khóa', revoked: 'Đã thu hồi', released: 'Đã gỡ', blocked: 'Bị chặn', disabled: 'Bị khóa',
};
