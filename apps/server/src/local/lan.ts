import os from 'node:os';

export interface LanAddress {
  /** Tên card mạng do hệ điều hành đặt (vd. "Wi-Fi", "Ethernet", "Local Area Connection* 10"). */
  name: string;
  address: string;
  /** Gợi ý cho giáo viên: Wi-Fi / dây mạng / điểm phát của máy / khác. */
  kind: 'wifi' | 'ethernet' | 'hotspot' | 'other';
  score: number;
}

const PRIVATE = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
// Card ảo (máy ảo, VPN, Docker, WSL...) mà điện thoại học sinh không thể tới được.
const VIRTUAL = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|docker|^br-|^veth|virbr|ZeroTier|Tailscale|Radmin|Hamachi|TAP-|OpenVPN|WireGuard|utun|vboxnet|vmnet/i;

/**
 * Các địa chỉ IPv4 mạng nội bộ của máy, sắp theo khả năng điện thoại học sinh truy cập được (tốt nhất trước).
 * 192.168.137.1 là địa chỉ khi laptop Windows tự bật "Điểm phát sóng di động" (Mobile hotspot).
 */
export function lanAddresses(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const i of list ?? []) {
      if (i.family !== 'IPv4' || i.internal || !PRIVATE.test(i.address)) continue;
      const kind: LanAddress['kind'] =
        i.address.startsWith('192.168.137.') ? 'hotspot' : /wi-?fi|wlan|wireless|wlp|^wl/i.test(name) ? 'wifi' : /ethernet|^eth|^en/i.test(name) ? 'ethernet' : 'other';
      const score = { wifi: 40, hotspot: 35, ethernet: 30, other: 10 }[kind];
      out.push({ name, address: i.address, kind, score });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.address.localeCompare(b.address));
}
