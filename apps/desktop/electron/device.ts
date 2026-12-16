import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { promisify } from 'node:util';
import type { DeviceInfo } from '@edu/shared';
import type { LocalDb } from './local-db.js';

const run = promisify(execFile);

/** Đọc mã định danh máy của hệ điều hành (Windows: MachineGuid). */
async function readMachineId(): Promise<string | null> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true });
      return stdout.match(/MachineGuid\s+REG_SZ\s+([\w-]+)/i)?.[1] ?? null;
    }
    if (process.platform === 'darwin') {
      const { stdout } = await run('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']);
      return stdout.match(/"IOPlatformUUID" = "([^"]+)"/)?.[1] ?? null;
    }
    for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
      const v = (await readFile(f, 'utf8').catch(() => '')).trim();
      if (v) return v;
    }
  } catch {
    /* rơi xuống phương án dự phòng */
  }
  return null;
}

/**
 * Fingerprint = SHA-256(machine id). Không gửi machine id gốc lên máy chủ.
 * Dự phòng: UUID ngẫu nhiên lưu trong CSDL cục bộ (yếu hơn — ghi nhận trong tài liệu).
 */
export async function getDeviceInfo(db: LocalDb, appVersion: string): Promise<DeviceInfo> {
  let id = await readMachineId();
  if (!id) {
    id = db.get<string>('device.fallbackId');
    if (!id) {
      id = randomUUID();
      db.set('device.fallbackId', id);
    }
  }
  return {
    fingerprint: createHash('sha256').update(`edu-interactive:${id}`).digest('hex'),
    name: os.hostname().slice(0, 120) || 'Máy tính',
    platform: process.platform,
    appVersion,
  };
}
