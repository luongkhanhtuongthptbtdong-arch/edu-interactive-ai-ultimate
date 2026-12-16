import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { app, BrowserWindow, dialog, ipcMain, shell, nativeTheme, Menu } from 'electron';
import { ZodError } from 'zod';
import { LocalDb } from './local-db.js';
import { SecureStore } from './secure-store.js';
import { ApiClient, validateServerUrl } from './api-client.js';
import { getDeviceInfo } from './device.js';
import { LicenseGuard } from './license-guard.js';
import { ContentStore } from './content-store.js';
import { extractDocument } from './doc-extract.js';

const isDev = !app.isPackaged && !!process.env.VITE_DEV_SERVER_URL;
const resourcesDir = app.isPackaged ? process.resourcesPath : join(__dirname, '..', 'resources');
const CHECKIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

if (process.env.EDU_USER_DATA_DIR) app.setPath('userData', process.env.EDU_USER_DATA_DIR);

function loadPublicKeys(): string[] {
  const pem = readFileSync(join(resourcesDir, 'license-public-keys.pem'), 'utf8');
  return pem.match(/-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/g)?.map((k) => k + '\n') ?? [];
}

let win: BrowserWindow | null = null;

async function bootstrap() {
  const wasm = app.isPackaged ? join(process.resourcesPath, 'sql-wasm.wasm') : join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  const db = await LocalDb.open(join(app.getPath('userData'), 'edu-local.sqlite'), wasm);
  const secure = new SecureStore(db);
  const api = new ApiClient(db, secure);
  const device = await getDeviceInfo(db, app.getVersion());
  const guard = new LicenseGuard(db, api, device, loadPublicKeys());

  const broadcast = (channel: string, payload: unknown) => win?.webContents.send(channel, payload);
  api.onSessionChange = (user) => broadcast('session:changed', user);
  const checkIn = async () => {
    const s = await guard.checkIn();
    broadcast('license:changed', s);
    return s;
  };

  // ---- IPC: chỉ những thao tác được liệt kê, mọi tham số đều được kiểm tra kiểu ----
  const str = (v: unknown, max = 2000) => (typeof v === 'string' && v.length <= max ? v : '');

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    deviceName: device.name,
    deviceId: device.fingerprint.slice(0, 12),
    secureStorage: secure.available,
    serverUrl: api.serverUrl,
  }));
  ipcMain.handle('settings:setServerUrl', (_e, url: unknown) => {
    try {
      return { ok: true, url: api.setServerUrl(validateServerUrl(str(url))) };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  });
  ipcMain.handle('server:health', () => api.publicRequest('GET', '/api/health'));
  ipcMain.handle('server:latestVersion', () => api.publicRequest('GET', `/api/versions/latest?current=${encodeURIComponent(app.getVersion())}`));

  ipcMain.handle('auth:session', () => ({ user: api.cachedUser, hasSession: api.hasRefreshToken }));
  ipcMain.handle('auth:login', async (_e, email: unknown, password: unknown) => {
    const r = await api.login(str(email, 254), str(password, 128));
    if (r.ok) void checkIn();
    return r;
  });
  ipcMain.handle('auth:register', async (_e, input: unknown) => {
    const i = (input ?? {}) as Record<string, unknown>;
    return api.register({ email: str(i.email, 254), password: str(i.password, 128), fullName: str(i.fullName, 120), school: str(i.school, 200) || undefined });
  });
  ipcMain.handle('auth:logout', async () => {
    await api.logout();
    return { ok: true };
  });
  ipcMain.handle('api:request', (_e, method: unknown, path: unknown, body: unknown) => {
    const m = str(method, 10).toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) return { ok: false, status: 0, error: { code: 'bad_method', message: 'Phương thức không hợp lệ' } };
    return api.request(m, str(path, 1000), body);
  });

  ipcMain.handle('license:state', () => guard.localState());
  ipcMain.handle('license:checkIn', () => checkIn());
  ipcMain.handle('license:activate', async (_e, key: unknown) => {
    const r = await guard.activate(str(key, 64));
    broadcast('license:changed', guard.localState());
    return r;
  });

  ipcMain.handle('prefs:get', (_e, key: unknown) => db.get(`pref.${str(key, 64)}`));
  ipcMain.handle('prefs:set', (_e, key: unknown, value: unknown) => {
    const k = str(key, 64);
    if (!k || JSON.stringify(value ?? null).length > 10_000) return false;
    db.set(`pref.${k}`, value);
    if (k === 'theme' && (value === 'dark' || value === 'light' || value === 'system')) nativeTheme.themeSource = value;
    return true;
  });
  ipcMain.handle('shell:openExternal', (_e, url: unknown) => {
    const u = str(url);
    if (/^https:\/\//i.test(u)) return shell.openExternal(u).then(() => true);
    return false;
  });

  // ---- Nội dung cục bộ (offline): giáo án, ngân hàng câu hỏi, đọc tài liệu ----
  const store = new ContentStore(db);
  const safe =
    <A extends unknown[]>(fn: (...a: A) => unknown) =>
    async (_e: Electron.IpcMainInvokeEvent, ...a: A) => {
      try {
        return { ok: true, data: await fn(...a) };
      } catch (err) {
        const message = err instanceof ZodError ? `Dữ liệu không hợp lệ: ${err.issues[0]?.path.join('.')} ${err.issues[0]?.message}` : (err as Error).message;
        return { ok: false, error: { code: 'local_error', message } };
      }
    };
  ipcMain.handle(
    'docs:pickAndExtract',
    safe(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Chọn tài liệu nguồn',
        properties: ['openFile'],
        filters: [{ name: 'Tài liệu', extensions: ['pdf', 'docx', 'pptx', 'txt', 'md'] }],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      return extractDocument(r.filePaths[0]);
    }),
  );
  ipcMain.handle('lessons:list', safe(() => store.listLessons()));
  ipcMain.handle('lessons:get', safe((id: unknown) => store.getLesson(str(id, 64))));
  ipcMain.handle('lessons:save', safe((input: unknown) => store.saveLesson(input)));
  ipcMain.handle('lessons:delete', safe((id: unknown) => store.deleteLesson(str(id, 64))));
  ipcMain.handle('questions:list', safe((filter: unknown) => store.listQuestions(filter)));
  ipcMain.handle('questions:facets', safe(() => store.facets()));
  ipcMain.handle('questions:save', safe((items: unknown) => store.saveQuestions(items)));
  ipcMain.handle('questions:delete', safe((ids: unknown) => store.deleteQuestions(ids)));
  ipcMain.handle(
    'questions:export',
    safe(async (filter: unknown) => {
      const data = store.exportQuestions(filter);
      const r = await dialog.showSaveDialog(win!, { title: 'Xuất ngân hàng câu hỏi', defaultPath: `ngan-hang-cau-hoi-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return null;
      await writeFile(r.filePath, JSON.stringify(data, null, 2), 'utf8');
      return { path: r.filePath, count: data.items.length };
    }),
  );
  ipcMain.handle(
    'questions:import',
    safe(async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Nhập ngân hàng câu hỏi', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePaths[0]) return null;
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readFile(r.filePaths[0], 'utf8'));
      } catch {
        throw new Error('File không phải JSON hợp lệ.');
      }
      return store.importQuestions(parsed);
    }),
  );

  const theme = db.get<string>('pref.theme');
  if (theme === 'dark' || theme === 'light' || theme === 'system') nativeTheme.themeSource = theme;

  createWindow();
  void checkIn();
  setInterval(() => void checkIn(), CHECKIN_INTERVAL_MS).unref();
  app.on('before-quit', () => db.close());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'EDU INTERACTIVE AI ULTIMATE',
    backgroundColor: '#0b1f3a',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  // Chặn điều hướng/mở cửa sổ ngoài ý muốn.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!(isDev && url.startsWith(process.env.VITE_DEV_SERVER_URL!))) e.preventDefault();
  });
  if (isDev) void win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else void win.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => (win = null));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  if (!isDev) Menu.setApplicationMenu(null);
  app.whenReady().then(bootstrap).catch((err) => {
    console.error('Khởi động thất bại:', err);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
}
