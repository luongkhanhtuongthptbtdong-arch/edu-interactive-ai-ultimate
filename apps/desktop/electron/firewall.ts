import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const FIREWALL_RULE = 'EDU INTERACTIVE - Lop hoc tren may nay';

export interface FirewallStatus {
  /** false trên hệ điều hành không phải Windows (không cần thao tác). */
  applicable: boolean;
  /** Đã có quy tắc cho phép của ứng dụng. */
  allowed: boolean;
}

/** Kiểm tra quy tắc tường lửa (không cần quyền quản trị). */
export async function firewallStatus(): Promise<FirewallStatus> {
  if (process.platform !== 'win32') return { applicable: false, allowed: true };
  try {
    await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_RULE}`], { windowsHide: true });
    return { applicable: true, allowed: true };
  } catch {
    return { applicable: true, allowed: false };
  }
}

const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Mở tường lửa Windows cho lớp học (Windows hiện hộp thoại UAC xin quyền quản trị):
 *  1. Xóa các quy tắc CHẶN mà Windows tự tạo cho ứng dụng nếu trước đây giáo viên bấm "Cancel" ở hộp thoại tường lửa
 *     (quy tắc chặn luôn thắng quy tắc cho phép).
 *  2. Cho phép kết nối vào chương trình này và cổng TCP của lớp học, ở MỌI loại mạng (Wi-Fi trường thường bị Windows
 *     xếp là "Public").
 */
export async function allowFirewall(exePath: string, port: number): Promise<FirewallStatus> {
  if (process.platform !== 'win32') return { applicable: false, allowed: true };
  if (!/^[^"\r\n]+\.exe$/i.test(exePath) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Tham số không hợp lệ.');
  const cmds = [
    `netsh advfirewall firewall delete rule name=all dir=in program="${exePath}"`,
    `netsh advfirewall firewall delete rule name="${FIREWALL_RULE}"`,
    `netsh advfirewall firewall add rule name="${FIREWALL_RULE}" dir=in action=allow program="${exePath}" enable=yes profile=any`,
    `netsh advfirewall firewall add rule name="${FIREWALL_RULE}" dir=in action=allow protocol=TCP localport=${port} enable=yes profile=any`,
  ].join(' & ');
  const ps = `$p = Start-Process -FilePath 'cmd.exe' -ArgumentList ${psQuote(`/c ${cmds}`)} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 120_000 });
  } catch (err) {
    // Giáo viên bấm "No" ở hộp thoại UAC => Start-Process báo lỗi "canceled by the user".
    const msg = String((err as { stderr?: string }).stderr ?? (err as Error).message);
    if (/cancel/i.test(msg)) throw new Error('Đã hủy: cần bấm "Có/Yes" ở hộp thoại của Windows để mở tường lửa.', { cause: err });
  }
  const st = await firewallStatus();
  if (!st.allowed) throw new Error('Chưa mở được tường lửa. Hãy thử lại, hoặc nhờ người quản trị máy (xem hướng dẫn).');
  return st;
}
