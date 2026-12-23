import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, shell, nativeTheme, nativeImage, Menu, session } from 'electron';
import { z, ZodError } from 'zod';
import { LocalDb } from './local-db.js';
import { SecureStore } from './secure-store.js';
import { ApiClient, validateServerUrl } from './api-client.js';
import { getDeviceInfo } from './device.js';
import { LicenseGuard, type AppMode } from './license-guard.js';
import { LocalClassroom } from './local-mode.js';
import { OwnerTools } from './owner-tools.js';
import { allowFirewall, firewallStatus } from './firewall.js';
import { selfTestAddin, selfTestFirewall, selfTestLocalServer, selfTestPptx, writeResult } from './self-test.js';
import { AddinInstaller } from './addin-install.js';
import { machineCode } from '@edu/license';
import { ContentStore } from './content-store.js';
import { extractDocument } from './doc-extract.js';
import { LIBRARY_KINDS, LibraryStore } from './library-store.js';
import { OCR_LANGS, OcrService, type OcrLang } from './ocr.js';
import { EXPORT_FORMATS, ExportService, safeFileName, tempHtml, type ExportFormat, type PdfPrinter } from './export-service.js';
import { deckFromLesson, deckPrintHtml, deckSchema, slideHtml, slideImageIds, slideStageHtml, type Deck } from '@edu/document-export';
import { DeckStore } from './deck-store.js';
import { buildScorm, SCORM_VERSIONS } from '@edu/scorm';
import { loadScormAssets } from '@edu/scorm/node';
import { LiveSocket } from './live-socket.js';
import { ALL_CONVERTERS, importPresentation, type Converter } from './pptx-import.js';
import { buildPptx, MEASURE_JS, type MeasuredBox, type SlideImage } from './slides-export.js';

const isDev = !app.isPackaged && !!process.env.VITE_DEV_SERVER_URL;
const resourcesDir = app.isPackaged ? process.resourcesPath : join(__dirname, '..', 'resources');
/** Tài nguyên máy chủ lớp học nhúng: bản đóng gói => resources/, chạy từ mã nguồn => local-dist/ (scripts/prepare-local.mjs). */
const localResourcesDir = app.isPackaged ? process.resourcesPath : join(__dirname, '..', 'local-dist');
const CHECKIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

if (process.env.EDU_USER_DATA_DIR) app.setPath('userData', process.env.EDU_USER_DATA_DIR);

function loadPublicKeys(): string[] {
  // Chỉ khi chạy từ mã nguồn (kiểm thử E2E): cho phép thêm khóa công khai để mô phỏng bản build lại với khóa của
  // chủ sở hữu. Bản đóng gói (app.isPackaged) bỏ qua biến này — không thể tự thêm khóa tin cậy vào ứng dụng đã cài.
  const extra = !app.isPackaged && process.env.EDU_EXTRA_PUBLIC_KEYS_FILE ? readFileSync(process.env.EDU_EXTRA_PUBLIC_KEYS_FILE, 'utf8') : '';
  const pem = readFileSync(join(resourcesDir, 'license-public-keys.pem'), 'utf8') + '\n' + extra;
  return pem.match(/-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/g)?.map((k) => k + '\n') ?? [];
}

let win: BrowserWindow | null = null;

async function bootstrap() {
  const wasm = app.isPackaged ? join(process.resourcesPath, 'sql-wasm.wasm') : join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  const db = await LocalDb.open(join(app.getPath('userData'), 'edu-local.sqlite'), wasm);
  const secure = new SecureStore(db);
  const api = new ApiClient(db, secure);
  const device = await getDeviceInfo(db, app.getVersion());
  // Chế độ dùng: 'local' (lớp học chạy ngay trên máy này) | 'server' (máy chủ của trường) | null (chưa chọn).
  // Bản cài cũ đã đăng nhập/kích hoạt với máy chủ => giữ nguyên chế độ máy chủ.
  // Bản build cho trường (có địa chỉ máy chủ gắn sẵn) và bản kiểm thử trỏ tới máy chủ => mặc định dùng máy chủ.
  if (!db.get<AppMode>('app.mode') && (api.hasRefreshToken || db.get('license.lease') || process.env.EDU_SERVER_URL || process.env.EDU_DEFAULT_SERVER_URL))
    db.set('app.mode', 'server');
  const mode = () => db.get<AppMode>('app.mode');
  const publicKeys = loadPublicKeys();
  const guard = new LicenseGuard(db, api, device, publicKeys, mode);
  const localClass = new LocalClassroom(db, secure, { userData: app.getPath('userData'), resourcesDir: localResourcesDir, packaged: app.isPackaged });
  const owner = new OwnerTools(db, publicKeys);
  app.on('will-quit', () => void localClass.stop());

  const broadcast = (channel: string, payload: unknown) => win?.webContents.send(channel, payload);
  const live = new LiveSocket({
    serverUrl: () => api.serverUrl,
    token: () => api.socketToken(),
    onEvent: (e) => broadcast('live:event', e),
    onStatus: (st) => broadcast('live:status', st),
  });
  api.onSessionChange = (user) => {
    if (!user) live.stop();
    broadcast('session:changed', user);
  };
  const checkIn = async () => {
    const s = await guard.checkIn();
    broadcast('license:changed', s);
    return s;
  };

  // ---- IPC: chỉ những thao tác được liệt kê, mọi tham số đều được kiểm tra kiểu ----
  const str = (v: unknown, max = 2000) => (typeof v === 'string' && v.length <= max ? v : '');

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
  const appInfo = () => ({
    version: app.getVersion(),
    platform: process.platform,
    deviceName: device.name,
    deviceId: device.fingerprint.slice(0, 12),
    secureStorage: secure.available,
    serverUrl: api.serverUrl,
    mode: mode(),
    machineCode: machineCode(device.fingerprint),
    teacherName: localClass.teacherName,
  });
  ipcMain.handle('app:info', () => appInfo());

  // ---- Chế độ dùng & lớp học trên máy này ----
  /** Khởi động máy chủ nhúng (sau khi mã kích hoạt hợp lệ) và đăng nhập tài khoản giáo viên của máy. */
  const startLocal = async () => {
    if (mode() !== 'local') return { ok: false as const, error: { code: 'wrong_mode', message: 'Ứng dụng không ở chế độ lớp học trên máy này.' } };
    if (guard.localState().status !== 'valid') return { ok: false as const, error: { code: 'license_required', message: 'Cần mã kích hoạt hợp lệ.' } };
    try {
      const c = await localClass.start();
      api.localUrl = c.url;
      if (!api.cachedUser || !api.hasRefreshToken || api.cachedUser.email !== c.email || api.cachedUser.fullName !== localClass.teacherName) {
        const r = await api.login(c.email, c.password);
        if (!r.ok) return { ok: false as const, error: ('error' in r && r.error) || { code: 'login_failed', message: 'Không đăng nhập được máy chủ lớp học.' } };
      }
      return { ok: true as const, data: { user: api.cachedUser, local: localClass.status() } };
    } catch (err) {
      return { ok: false as const, error: { code: 'local_start_failed', message: (err as Error).message } };
    }
  };
  ipcMain.handle('mode:set', async (_e, m: unknown, teacherName: unknown) => {
    if (m !== 'local' && m !== 'server') return { ok: false, message: 'Chế độ không hợp lệ.' };
    if (m === 'local' && str(teacherName, 120).trim()) localClass.teacherName = str(teacherName, 120);
    if (m !== mode()) {
      live.stop();
      // Phiên đăng nhập thuộc về máy chủ cũ: bỏ phiên (không gọi mạng), không xóa dữ liệu soạn thảo trên máy.
      api.clearSession();
      if (m === 'server') {
        api.localUrl = null;
        await localClass.stop();
      }
      db.set('app.mode', m);
    }
    broadcast('license:changed', guard.localState());
    return { ok: true, info: appInfo() };
  });
  ipcMain.handle('local:start', () => startLocal());
  ipcMain.handle('local:status', () => localClass.status());
  ipcMain.handle('local:setAddress', (_e, address: unknown) => {
    const a = str(address, 64);
    if (a && !/^\d{1,3}(\.\d{1,3}){3}$/.test(a)) return localClass.status();
    localClass.setPreferredAddress(a || null);
    return localClass.status();
  });
  ipcMain.handle('local:setTeacherName', async (_e, name: unknown) => {
    localClass.teacherName = str(name, 120);
    return startLocal();
  });
  ipcMain.handle('local:firewallStatus', () => firewallStatus());
  ipcMain.handle(
    'local:allowFirewall',
    safe(() => allowFirewall(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, localClass.status().port ?? localClass.port)),
  );
  // ---- PowerPoint Add-in trên chính máy này (chế độ Lớp học trên máy này) ----
  const addin = new AddinInstaller(join(app.getPath('userData'), 'powerpoint-addin'));
  const addinBase = () => {
    const i = localClass.addinInfo();
    return { url: i.url, thumbprint: i.thumbprint, reason: !localClass.status().running ? 'Hãy bật "Lớp học trên máy này" trước.' : i.error };
  };
  ipcMain.handle('addin:status', safe(() => addin.status(addinBase())));
  ipcMain.handle(
    'addin:install',
    safe(async () => {
      const i = localClass.addinInfo();
      if (!i.url || !i.caPem || !i.thumbprint) throw new Error(i.error ?? 'Lớp học trên máy này chưa mở cổng HTTPS cho Add-in. Hãy khởi động lại ứng dụng.');
      await addin.install(i.url, i.caPem, i.thumbprint);
      return addin.status(addinBase());
    }),
  );
  ipcMain.handle(
    'addin:uninstall',
    safe(async () => {
      await addin.uninstall(localClass.addinInfo().thumbprint);
      return addin.status(addinBase());
    }),
  );
  ipcMain.handle(
    'addin:pairCode',
    safe(() => {
      const c = localClass.newPairingCode();
      return { code: c.code, expiresAt: c.expiresAt.toISOString() };
    }),
  );
  ipcMain.handle('license:activateOffline', async (_e, code: unknown) => {
    const r = guard.activateOffline(str(code, 8000));
    if (r.ok) broadcast('license:changed', r.state);
    return r;
  });

  // ---- Công cụ chủ sở hữu: tạo/mở khóa, cấp mã kích hoạt ngoại tuyến ----
  ipcMain.handle('owner:status', () => owner.status());
  ipcMain.handle(
    'owner:create',
    safe(async (passphrase: unknown) => {
      const text = owner.create(str(passphrase, 200));
      const r = await dialog.showSaveDialog(win!, {
        title: 'Lưu tệp khóa chủ sở hữu (giữ bí mật, sao lưu ra USB)',
        defaultPath: join(app.getPath('documents'), `edu-khoa-chu-so-huu-${owner.status().keyId}.json`),
        filters: [{ name: 'Khóa chủ sở hữu EDU', extensions: ['json'] }],
      });
      if (r.canceled || !r.filePath) {
        owner.lock();
        throw new Error('Đã hủy: khóa chưa được lưu nên không được dùng. Hãy tạo lại và chọn nơi lưu.');
      }
      await writeFile(r.filePath, text, { mode: 0o600 });
      return { ...owner.status(), savedPath: r.filePath };
    }),
  );
  ipcMain.handle(
    'owner:open',
    safe(async (passphrase: unknown) => {
      const r = await dialog.showOpenDialog(win!, { title: 'Mở tệp khóa chủ sở hữu', properties: ['openFile'], filters: [{ name: 'Khóa chủ sở hữu EDU', extensions: ['json'] }] });
      if (r.canceled || !r.filePaths[0]) return null;
      if ((await stat(r.filePaths[0])).size > 64 * 1024) throw new Error('Tệp không phải khóa chủ sở hữu EDU.');
      return owner.open(await readFile(r.filePaths[0], 'utf8'), str(passphrase, 200));
    }),
  );
  ipcMain.handle('owner:lock', () => {
    owner.lock();
    return owner.status();
  });
  ipcMain.handle('owner:issue', safe((input: unknown) => owner.issue(input)));
  ipcMain.handle('owner:issued', () => owner.issued());
  ipcMain.handle(
    'owner:savePublicKey',
    safe(async () => {
      const pem = owner.status().publicKeyPem;
      if (!pem) throw new Error('Chưa mở khóa chủ sở hữu.');
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu khóa công khai', defaultPath: join(app.getPath('documents'), 'license-public-keys.pem'), filters: [{ name: 'PEM', extensions: ['pem'] }] });
      if (r.canceled || !r.filePath) return null;
      await writeFile(r.filePath, pem);
      return r.filePath;
    }),
  );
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

  // ---- Giai đoạn 3: thư viện học liệu, ảnh, OCR ngoại tuyến, ảnh → bài toán (AI) ----
  const library = new LibraryStore(db, join(app.getPath('userData'), 'library'));
  const ocr = new OcrService({
    dir: app.isPackaged ? join(process.resourcesPath, 'ocr') : join(__dirname, '..', 'ocr-dist'),
    cacheDir: join(app.getPath('userData'), 'ocr-cache'),
  });
  app.on('will-quit', () => void ocr.terminate());

  /** Ảnh đang làm việc giữ trong tiến trình main (không gửi dữ liệu lớn qua IPC nhiều lần). */
  interface WorkImage { fileName: string; path: string; img: Electron.NativeImage; libraryId: string | null }
  const images = new Map<string, WorkImage>();
  const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
  const fit = (img: Electron.NativeImage, max: number) => {
    const { width, height } = img.getSize();
    const k = Math.min(1, max / Math.max(width, height));
    return k < 1 ? img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' }) : img;
  };
  const openImage = async (path: string, libraryId: string | null, displayName = basename(path)) => {
    const st = await stat(path);
    if (st.size > MAX_IMAGE_BYTES) throw new Error('Ảnh lớn hơn 30 MB.');
    const img = nativeImage.createFromBuffer(await readFile(path));
    if (img.isEmpty()) throw new Error('Không đọc được ảnh. Hỗ trợ ảnh PNG hoặc JPEG.');
    const id = randomUUID();
    images.set(id, { fileName: displayName, path, img, libraryId });
    while (images.size > 6) images.delete(images.keys().next().value!);
    const { width, height } = img.getSize();
    return { imageId: id, fileName: displayName, width, height, libraryId, preview: fit(img, 1400).toDataURL() };
  };
  const workImage = (id: unknown) => {
    const w = images.get(str(id, 64));
    if (!w) throw new Error('Ảnh không còn trong phiên làm việc, hãy chọn lại.');
    return w;
  };

  ipcMain.handle('library:list', safe((filter: unknown) => library.list(filter ?? {})));
  ipcMain.handle('library:facets', safe(() => library.facets()));
  ipcMain.handle('library:get', safe((id: unknown) => library.get(str(id, 64))));
  ipcMain.handle('library:update', safe((id: unknown, meta: unknown) => library.update(str(id, 64), meta)));
  ipcMain.handle('library:setText', safe((id: unknown, text: unknown) => library.setText(str(id, 64), text, 'manual', 'Giáo viên nhập/sửa')));
  ipcMain.handle('library:delete', safe((id: unknown) => library.delete(str(id, 64))));
  ipcMain.handle(
    'library:import',
    safe(async (meta: unknown) => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Thêm học liệu vào thư viện',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Học liệu', extensions: Object.values(LIBRARY_KINDS).flat().map((e) => e.slice(1)) },
        ],
      });
      if (r.canceled || !r.filePaths.length) return null;
      return library.importFiles(r.filePaths, (meta ?? {}) as Record<string, unknown>);
    }),
  );
  ipcMain.handle(
    'library:open',
    safe(async (id: unknown) => {
      const err = await shell.openPath(library.filePath(str(id, 64)));
      if (err) throw new Error(`Không mở được tệp: ${err}`);
      return true;
    }),
  );
  ipcMain.handle('library:reveal', safe((id: unknown) => shell.showItemInFolder(library.filePath(str(id, 64)))));
  ipcMain.handle(
    'library:saveCopy',
    safe(async (id: unknown) => {
      const item = library.get(str(id, 64));
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu bản sao', defaultPath: item.fileName });
      if (r.canceled || !r.filePath) return null;
      await copyFile(library.filePath(item.id), r.filePath);
      return r.filePath;
    }),
  );
  ipcMain.handle(
    'library:asSource',
    safe((id: unknown) => {
      const it = library.get(str(id, 64));
      if (!it.text.trim()) throw new Error('Học liệu này chưa có nội dung chữ (ảnh cần nhận dạng OCR trước).');
      return { fileName: it.fileName, kind: it.kind, text: it.text.slice(0, 60_000), chars: it.text.length, truncated: it.text.length > 60_000 };
    }),
  );

  ipcMain.handle('ocr:status', () => ({ ...ocr.available(), langs: OCR_LANGS }));
  ipcMain.handle(
    'images:pick',
    safe(async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Chọn ảnh đề bài / tài liệu', properties: ['openFile'], filters: [{ name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg'] }] });
      if (r.canceled || !r.filePaths[0]) return null;
      return openImage(r.filePaths[0], null);
    }),
  );
  ipcMain.handle(
    'images:fromLibrary',
    safe(async (id: unknown) => {
      const it = library.get(str(id, 64));
      if (it.kind !== 'image') throw new Error('Học liệu này không phải ảnh.');
      return openImage(library.filePath(it.id), it.id, it.fileName);
    }),
  );
  ipcMain.handle(
    'ocr:recognize',
    safe(async (imageId: unknown, langs: unknown) => {
      const w = workImage(imageId);
      const ls = (Array.isArray(langs) ? langs : ['vie', 'eng']).filter((l): l is OcrLang => (OCR_LANGS as readonly string[]).includes(l as string));
      if (!ls.length) throw new Error('Chọn ít nhất một ngôn ngữ nhận dạng.');
      return ocr.recognize(fit(w.img, 3000).toPNG(), ls);
    }),
  );
  ipcMain.handle(
    'scan:imageProblem',
    safe(async (imageId: unknown, opts: unknown) => {
      const w = workImage(imageId);
      const o = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>;
      // Ảnh gửi AI: tối đa 2048 px, JPEG 85% (đủ đọc chữ, giảm dung lượng/chi phí). Ảnh không được máy chủ lưu lại.
      const base64 = fit(w.img, 2048).toJPEG(85).toString('base64');
      const body = {
        image: { mimeType: 'image/jpeg', base64 },
        task: o.task === 'solve' ? 'solve' : 'transcribe',
        ...(typeof o.subject === 'string' && o.subject ? { subject: o.subject.slice(0, 80) } : {}),
        ...(typeof o.grade === 'number' ? { grade: o.grade } : {}),
        ...(typeof o.ocrText === 'string' && o.ocrText.trim() ? { ocrText: o.ocrText.slice(0, 20_000) } : {}),
        ...(typeof o.instructions === 'string' && o.instructions.trim() ? { instructions: o.instructions.slice(0, 1000) } : {}),
      };
      const r = await api.request('POST', '/api/ai/image-problem', body);
      if (!r.ok) throw new Error(r.error?.message ?? 'Lỗi gọi AI');
      return r.data;
    }),
  );
  ipcMain.handle(
    'scan:saveToLibrary',
    safe(async (imageId: unknown, text: unknown, meta: unknown) => {
      const w = workImage(imageId);
      const t = typeof text === 'string' ? text : '';
      let id = w.libraryId;
      if (!id) {
        const r = await library.importFiles([w.path], (meta ?? {}) as Record<string, unknown>);
        id = r.added[0]?.id ?? null;
        if (!id) throw new Error(r.skipped[0]?.reason ?? 'Không thêm được ảnh vào thư viện');
        w.libraryId = id;
      }
      return library.setText(id, t, 'ocr', 'Nhận dạng chữ (OCR)');
    }),
  );
  ipcMain.handle(
    'files:saveExport',
    safe(async (kind: unknown, name: unknown, data: unknown) => {
      const k = str(kind, 8);
      const spec: Record<string, { ext: string; label: string; max: number }> = {
        svg: { ext: 'svg', label: 'Ảnh vector SVG', max: 10_000_000 },
        png: { ext: 'png', label: 'Ảnh PNG', max: 30_000_000 },
        txt: { ext: 'txt', label: 'Văn bản', max: 5_000_000 },
        csv: { ext: 'csv', label: 'Bảng tính CSV (Excel)', max: 10_000_000 },
      };
      const sp = spec[k];
      if (!sp || typeof data !== 'string' || data.length > sp.max) throw new Error('Dữ liệu xuất không hợp lệ.');
      const safeName = str(name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'ket-qua';
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu tệp', defaultPath: `${safeName}.${sp.ext}`, filters: [{ name: sp.label, extensions: [sp.ext] }] });
      if (r.canceled || !r.filePath) return null;
      if (k === 'png') {
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(data);
        if (!m) throw new Error('Ảnh PNG không hợp lệ.');
        await writeFile(r.filePath, Buffer.from(m[1]!, 'base64'));
      } else await writeFile(r.filePath, data, 'utf8');
      return r.filePath;
    }),
  );

  // ---- Lớp học trực tiếp: theo dõi thời gian thực + xuất bảng điểm ----
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  ipcMain.handle(
    'live:watch',
    safe((sessionId: unknown) => {
      const id = sessionId === null ? null : str(sessionId, 40);
      if (id !== null && !uuidRe.test(id)) throw new Error('Mã phiên không hợp lệ.');
      live.watch(id);
      return true;
    }),
  );
  ipcMain.handle(
    'live:exportCsv',
    safe(async (sessionId: unknown, name: unknown) => {
      const id = str(sessionId, 40);
      if (!uuidRe.test(id)) throw new Error('Mã phiên không hợp lệ.');
      const r = await api.requestText(`/api/live/sessions/${id}/export.csv`);
      if (!r.ok || r.data === undefined) throw new Error(r.error?.message ?? 'Không tải được bảng điểm.');
      const safeName = str(name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'bang-diem';
      const d = await dialog.showSaveDialog(win!, { title: 'Lưu bảng điểm', defaultPath: `${safeName}.csv`, filters: [{ name: 'Bảng tính CSV (Excel)', extensions: ['csv'] }] });
      if (d.canceled || !d.filePath) return null;
      // fetch().text() bỏ BOM: thêm lại để Excel nhận đúng UTF-8 (tiếng Việt).
      await writeFile(d.filePath, r.data.startsWith('\ufeff') ? r.data : '\ufeff' + r.data, 'utf8');
      return d.filePath;
    }),
  );

  // ---- Xuất Word / PDF / HTML ----
  const exporter = new ExportService(store, app.isPackaged ? join(process.resourcesPath, 'export') : join(__dirname, '..', 'export-dist'), printPdf);
  /** Chỉ mở/hiện trong thư mục những tệp chính ứng dụng vừa xuất. */
  const exported = new Set<string>();
  ipcMain.handle('questions:stats', safe((subject: unknown, grade: unknown) => store.questionStats(subject, grade)));
  ipcMain.handle('export:examPlan', safe((input: unknown) => exporter.planExam(input)));
  ipcMain.handle(
    'export:examBuild',
    safe(async (input: unknown) => {
      const r = await dialog.showOpenDialog(win!, { title: 'Chọn thư mục lưu đề và đáp án', properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      const out = await exporter.exportExam(input, r.filePaths[0]);
      exported.add(out.dir);
      out.files.forEach((f) => exported.add(f));
      return out;
    }),
  );
  ipcMain.handle(
    'export:lesson',
    safe(async (id: unknown, format: unknown) => {
      const fmt = EXPORT_FORMATS.includes(format as ExportFormat) ? (format as ExportFormat) : null;
      if (!fmt) throw new Error('Định dạng xuất không hợp lệ.');
      const { doc, title } = exporter.lessonDoc(str(id, 64));
      const labels: Record<ExportFormat, string> = { docx: 'Tài liệu Word', pdf: 'Tài liệu PDF', html: 'Trang web HTML5' };
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu giáo án', defaultPath: `${safeFileName(`Giao an - ${title}`)}.${fmt}`, filters: [{ name: labels[fmt], extensions: [fmt] }] });
      if (r.canceled || !r.filePath) return null;
      const out = await exporter.render(doc, fmt);
      await writeFile(r.filePath, out.data);
      exported.add(r.filePath);
      return { path: r.filePath, warnings: out.warnings };
    }),
  );
  ipcMain.handle(
    'export:open',
    safe(async (p: unknown) => {
      const f = str(p, 4000);
      if (!exported.has(f)) throw new Error('Chỉ mở được tệp vừa xuất.');
      const err = await shell.openPath(f);
      if (err) throw new Error(err);
      return true;
    }),
  );
  ipcMain.handle(
    'export:reveal',
    safe((p: unknown) => {
      const f = str(p, 4000);
      if (!exported.has(f)) throw new Error('Chỉ mở được tệp vừa xuất.');
      shell.showItemInFolder(f);
      return true;
    }),
  );

  // ---- Bài trình chiếu ----
  const decks = new DeckStore(db);
  /** Ảnh thư viện cho slide: thu nhỏ tối đa 1920 px, giữ trong bộ nhớ đệm nhỏ. */
  const slideImages = new Map<string, SlideImage>();
  // Ảnh trang của bài giảng nhập từ PDF (mỗi trang một ảnh JPEG), mã ảnh dạng "pg:<uuid>".
  const pageDir = join(app.getPath('userData'), 'deck-images');
  const PAGE_ID = /^pg:([0-9a-f-]{36})$/;
  const pagePath = (id: string) => {
    const m = PAGE_ID.exec(id);
    if (!m) throw new Error('Mã ảnh trang không hợp lệ.');
    const jpg = join(pageDir, `${m[1]}.jpg`);
    return existsSync(jpg) ? jpg : join(pageDir, `${m[1]}.png`);
  };
  const slideImage = (libraryId: string): SlideImage => {
    const hit = slideImages.get(libraryId);
    if (hit) return hit;
    const isPage = libraryId.startsWith('pg:');
    const it = isPage ? null : library.get(libraryId);
    if (it && it.kind !== 'image') throw new Error('Học liệu này không phải ảnh.');
    const file = isPage ? pagePath(libraryId) : library.filePath(it!.id);
    let img = nativeImage.createFromPath(file);
    if (img.isEmpty()) throw new Error('Không đọc được ảnh.');
    const sz = img.getSize();
    if (sz.width > 1920 || sz.height > 1920) img = img.resize(sz.width >= sz.height ? { width: 1920 } : { height: 1920 });
    const out = img.getSize();
    const png = (isPage ? file : it!.fileName).toLowerCase().endsWith('.png');
    const v: SlideImage = { data: png ? img.toDataURL() : `data:image/jpeg;base64,${img.toJPEG(88).toString('base64')}`, widthPx: out.width, heightPx: out.height };
    if (slideImages.size > 40) slideImages.delete(slideImages.keys().next().value!);
    slideImages.set(libraryId, v);
    return v;
  };
  const deckImages = (deck: Deck) => {
    const m = new Map<string, string>();
    for (const sl of deck.slides)
      for (const id of [...(sl.imageId ? [sl.imageId] : []), ...slideImageIds(sl)])
        if (!m.has(id))
          try {
            m.set(id, slideImage(id).data);
          } catch {
            /* ảnh đã bị xóa khỏi thư viện: slide hiện "Không tải được ảnh" */
          }
    return m;
  };
  ipcMain.handle('decks:list', safe(() => decks.list()));
  ipcMain.handle('decks:get', safe((id: unknown) => decks.get(id)));
  ipcMain.handle('decks:save', safe((id: unknown, deck: unknown) => decks.save(id, deck)));
  ipcMain.handle('decks:delete', safe((id: unknown) => decks.delete(id)));
  ipcMain.handle(
    'decks:fromLesson',
    safe((lessonId: unknown) => {
      const l = store.getLesson(str(lessonId, 64));
      if (!l) throw new Error('Không tìm thấy giáo án.');
      return deckFromLesson(l.content, { subject: l.subject, grade: l.grade });
    }),
  );
  ipcMain.handle('slides:image', safe((libraryId: unknown) => slideImage(str(libraryId, 64)).data));
  // Nhập bài giảng có sẵn: giáo viên lưu PowerPoint thành PDF; trang PDF được vẽ thành ảnh ở cửa sổ ứng dụng rồi lưu tại đây.
  ipcMain.handle(
    'decks:pickPresentation',
    safe(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Chọn bài giảng (PowerPoint hoặc PDF)',
        properties: ['openFile'],
        filters: [{ name: 'Bài giảng PowerPoint hoặc PDF', extensions: ['pptx', 'ppt', 'pdf'] }, { name: 'PowerPoint', extensions: ['pptx', 'ppt'] }, { name: 'PDF', extensions: ['pdf'] }],
      });
      const file = r.canceled ? undefined : r.filePaths[0];
      if (!file) return null;
      if (/\.pdf$/i.test(file)) {
        const st = await stat(file);
        if (st.size > 150 * 1024 * 1024) throw new Error('Tệp PDF quá lớn (tối đa 150 MB).');
        const data = await readFile(file);
        if (data.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('Tệp không phải PDF hợp lệ.');
        return { kind: 'pdf', fileName: basename(file), method: 'pdf', data: new Uint8Array(data), slides: null, totalSlides: 0, truncated: false, tried: [] };
      }
      if (!/\.pptx?$/i.test(file)) throw new Error('Chỉ nhập được tệp PowerPoint (.pptx, .ppt) hoặc PDF.');
      // Chỉ khi chạy từ mã nguồn (kiểm thử): chọn phần mềm chuyển đổi được dùng (vd. "none" để thử cách tự đọc tệp).
      const dev = !app.isPackaged ? process.env.EDU_DEV_PPTX_CONVERTERS : undefined;
      const converters = dev !== undefined ? (dev.split(',').filter((c) => (ALL_CONVERTERS as string[]).includes(c)) as Converter[]) : ALL_CONVERTERS;
      return importPresentation(file, {
        converters,
        saveImage: async (pic) => {
          await mkdir(pageDir, { recursive: true });
          const id = randomUUID();
          await writeFile(join(pageDir, `${id}.${pic.mime === 'image/png' ? 'png' : 'jpg'}`), pic.data);
          return `pg:${id}`;
        },
      });
    }),
  );
  ipcMain.handle(
    'decks:savePageImage',
    safe(async (dataUrl: unknown) => {
      const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(str(dataUrl, 30_000_000));
      if (!m) throw new Error('Ảnh trang không hợp lệ.');
      const buf = Buffer.from(m[2]!, 'base64');
      const ok = m[1] === 'png' ? buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : buf[0] === 0xff && buf[1] === 0xd8;
      if (!ok || buf.length > 20 * 1024 * 1024) throw new Error('Ảnh trang không hợp lệ.');
      await mkdir(pageDir, { recursive: true });
      const id = randomUUID();
      await writeFile(join(pageDir, `${id}.${m[1] === 'png' ? 'png' : 'jpg'}`), buf);
      return `pg:${id}`;
    }),
  );
  /** Chèn ảnh từ máy vào slide: chuẩn hóa (tối đa 2400 px, PNG nếu có nền trong suốt, còn lại JPEG) rồi lưu riêng như ảnh trang. */
  ipcMain.handle(
    'decks:pickImage',
    safe(async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Chèn ảnh vào slide', properties: ['openFile'], filters: [{ name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }] });
      if (r.canceled || !r.filePaths[0]) return null;
      const file = r.filePaths[0];
      if ((await stat(file)).size > 25 * 1024 * 1024) throw new Error('Ảnh lớn hơn 25 MB.');
      let img = nativeImage.createFromPath(file);
      if (img.isEmpty()) throw new Error('Không đọc được ảnh (định dạng không hỗ trợ hoặc tệp hỏng).');
      const sz = img.getSize();
      if (sz.width > 2400 || sz.height > 2400) img = img.resize(sz.width >= sz.height ? { width: 2400 } : { height: 2400 });
      const png = /\.(png|gif|webp)$/i.test(file);
      await mkdir(pageDir, { recursive: true });
      const id = randomUUID();
      await writeFile(join(pageDir, `${id}.${png ? 'png' : 'jpg'}`), png ? img.toPNG() : img.toJPEG(88));
      const out = img.getSize();
      return { id: `pg:${id}`, width: out.width, height: out.height };
    }),
  );
  ipcMain.handle(
    'decks:exportPptx',
    safe(async (input: unknown) => {
      const deck = deckSchema.parse(input);
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu PowerPoint', defaultPath: `${safeFileName(deck.title, 'bai-trinh-chieu')}.pptx`, filters: [{ name: 'PowerPoint', extensions: ['pptx'] }] });
      if (r.canceled || !r.filePath) return null;
      const out = await withSlideStage(exporter.katexCss(), (measure) =>
        buildPptx(
          deck,
          (sl, i) => slideHtml(sl, deck.theme, { number: i + 1, total: deck.slides.length, images: deckImages({ ...deck, slides: [sl] }) }),
          measure,
          async (id) => {
            try {
              return slideImage(id);
            } catch {
              return null;
            }
          },
        ),
      );
      await writeFile(r.filePath, out.data);
      exported.add(r.filePath);
      return { path: r.filePath, mathImages: out.mathImages, warnings: out.warnings };
    }),
  );
  ipcMain.handle(
    'decks:exportPdf',
    safe(async (input: unknown) => {
      const deck = deckSchema.parse(input);
      const r = await dialog.showSaveDialog(win!, { title: 'Lưu PDF', defaultPath: `${safeFileName(deck.title, 'bai-trinh-chieu')}.pdf`, filters: [{ name: 'Tài liệu PDF', extensions: ['pdf'] }] });
      if (r.canceled || !r.filePath) return null;
      await writeFile(r.filePath, await printPdf(deckPrintHtml(deck, exporter.katexCss(), deckImages(deck))));
      exported.add(r.filePath);
      return { path: r.filePath };
    }),
  );

  // ---- Gói SCORM (eLearning) ----
  const scormRequestSchema = z.object({
    version: z.enum(SCORM_VERSIONS),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).default(''),
    deckId: z.string().min(1).max(64).nullable(),
    questionIds: z.array(z.string().min(1).max(64)).max(100),
    quizTitle: z.string().trim().min(1).max(200).default('Bài kiểm tra'),
    passPercent: z.number().int().min(0).max(100),
    showAnswers: z.boolean(),
    allowRetry: z.boolean(),
    /** Điểm từng câu (theo id); thiếu thì dùng điểm lưu trong câu hoặc 1. */
    points: z.record(z.string(), z.number().min(0).max(100)).default({}),
  });
  ipcMain.handle(
    'scorm:build',
    safe(async (input: unknown) => {
      const r = scormRequestSchema.parse(input);
      const deck = r.deckId ? decks.get(r.deckId).deck : null;
      const items = r.questionIds.length ? store.getQuestions(r.questionIds) : [];
      const assets = loadScormAssets(exporter.katexCss(), join(app.isPackaged ? join(process.resourcesPath, 'export') : join(__dirname, '..', 'export-dist'), 'scorm'));
      const out = await buildScorm(
        {
          version: r.version,
          title: r.title,
          description: r.description,
          deck,
          quiz: items.length
            ? { title: r.quizTitle, passPercent: r.passPercent, showAnswers: r.showAnswers, allowRetry: r.allowRetry, questions: items.map((it) => ({ question: it.question, points: r.points[it.id] })) }
            : null,
        },
        assets,
        { images: deck ? deckImages(deck) : undefined },
      );
      const d = await dialog.showSaveDialog(win!, { title: 'Lưu gói SCORM', defaultPath: out.fileName, filters: [{ name: 'Gói SCORM (.zip)', extensions: ['zip'] }] });
      if (d.canceled || !d.filePath) return null;
      await writeFile(d.filePath, out.zip);
      exported.add(d.filePath);
      return { path: d.filePath, warnings: out.warnings, slideCount: out.slideCount, questionCount: out.questionCount, size: out.zip.byteLength };
    }),
  );

  const theme = db.get<string>('pref.theme');
  if (theme === 'dark' || theme === 'light' || theme === 'system') nativeTheme.themeSource = theme;

  createWindow();
  void checkIn();
  setInterval(() => void checkIn(), CHECKIN_INTERVAL_MS).unref();
  app.on('before-quit', () => db.close());
}

/**
 * HTML → PDF bằng cửa sổ Chromium ẩn: phiên riêng (partition) chặn mọi yêu cầu mạng, không preload, sandbox,
 * HTML có CSP cấm script. Chạy tuần tự để không mở nhiều cửa sổ cùng lúc.
 */
let printQueue: Promise<unknown> = Promise.resolve();
let printSessionReady = false;
const printPdf: PdfPrinter = (html, footerTemplate) => {
  const job = printQueue.then(async () => {
    const ses = isolatedSession();
    const tmp = await tempHtml(app.getPath('temp'), html);
    const pw = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
    });
    try {
      pw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      pw.webContents.on('will-navigate', (e) => e.preventDefault());
      await pw.loadFile(tmp.path);
      await pw.webContents.executeJavaScript('document.fonts.ready.then(() => document.fonts.size)', true);
      const pdf = await pw.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: !!footerTemplate,
        headerTemplate: '<span></span>',
        footerTemplate: footerTemplate ?? '<span></span>',
        generateTaggedPDF: true,
      });
      return new Uint8Array(pdf);
    } finally {
      pw.destroy();
      await tmp.cleanup();
    }
  });
  printQueue = job.catch(() => undefined);
  return job;
};

/** Phiên trình duyệt riêng cho in/đo: chặn mọi yêu cầu mạng và quyền. */
function isolatedSession() {
  const ses = session.fromPartition('edu-print');
  if (!printSessionReady) {
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data):/i.test(d.url) }));
    ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    printSessionReady = true;
  }
  return ses;
}

/**
 * Cửa sổ dựng ngoài màn hình (offscreen) để đo bố cục slide (toạ độ CSS của khung 1920×1080, không phụ thuộc kích thước cửa sổ)
 * và chụp ảnh công thức: mỗi vùng được dịch về góc trên-trái và phóng tối đa 2× vừa khung nhìn, rồi cắt từ khung hình paint.
 */
async function withSlideStage<T>(katexCss: string, fn: (measure: (html: string) => Promise<MeasuredBox[]>) => Promise<T>): Promise<T> {
  const job = printQueue.then(async () => {
    const tmp = await tempHtml(app.getPath('temp'), slideStageHtml(katexCss));
    const sw = new BrowserWindow({
      show: false,
      width: 1920,
      height: 1080,
      useContentSize: true,
      webPreferences: { session: isolatedSession(), offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
    });
    const settle = 'document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))))';
    const frame = () =>
      new Promise<Electron.NativeImage>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Không dựng được hình công thức (hết thời gian chờ).')), 10000);
        sw.webContents.once('paint', (_e, _dirty, img) => {
          clearTimeout(t);
          resolve(img);
        });
        sw.webContents.invalidate();
      });
    try {
      sw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      sw.webContents.on('will-navigate', (e) => e.preventDefault());
      sw.webContents.setFrameRate(30);
      await sw.loadFile(tmp.path);
      const measure = async (html: string): Promise<MeasuredBox[]> => {
        await sw.webContents.executeJavaScript(
          `(() => { const r = document.getElementById('root'); r.style.transform = 'none'; r.style.transformOrigin = '0 0'; r.innerHTML = ${JSON.stringify(html)}; return ${settle}; })()`,
          true,
        );
        const boxes = (await sw.webContents.executeJavaScript(MEASURE_JS, true)) as MeasuredBox[];
        for (const box of boxes) {
          if (!box.math) continue;
          const b = box.tight ?? box;
          if (b.w < 1 || b.h < 1) continue;
          const view = (await sw.webContents.executeJavaScript(
            `(() => { const vw = window.innerWidth, vh = window.innerHeight; const s = Math.min(2, vw / ${b.w}, vh / ${b.h});
              document.getElementById('root').style.transform = 'translate(' + (-${b.x} * s) + 'px,' + (-${b.y} * s) + 'px) scale(' + s + ')';
              return ${settle}.then(() => ({ vw, s })); })()`,
            true,
          )) as { vw: number; s: number };
          const img = await frame();
          const px = img.getSize().width / view.vw; // điểm ảnh khung hình trên 1 px CSS khung nhìn
          const crop = img.crop({ x: 0, y: 0, width: Math.min(img.getSize().width, Math.ceil(b.w * view.s * px)), height: Math.min(img.getSize().height, Math.ceil(b.h * view.s * px)) });
          if (!crop.isEmpty()) box.png = new Uint8Array(crop.toPNG());
        }
        return boxes;
      };
      return await fn(measure);
    } finally {
      sw.destroy();
      await tmp.cleanup();
    }
  });
  printQueue = job.catch(() => undefined);
  return job;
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

const selfTest = process.argv.find((a) => a === '--self-test-local-server' || a === '--self-test-firewall' || a === '--self-test-pptx' || a === '--self-test-addin');
if (selfTest) {
  // Chế độ tự kiểm tra (CI): không mở cửa sổ, ghi kết quả JSON ra EDU_SELF_TEST_OUT (hoặc stdout) rồi thoát.
  app
    .whenReady()
    .then(async () => {
      const r =
        selfTest === '--self-test-firewall'
          ? await selfTestFirewall(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath)
          : selfTest === '--self-test-pptx'
            ? await selfTestPptx()
            : selfTest === '--self-test-addin'
              ? await selfTestAddin(localResourcesDir)
              : await selfTestLocalServer(localResourcesDir);
      await writeResult(process.env.EDU_SELF_TEST_OUT, r);
      app.exit(r.ok ? 0 : 1);
    })
    .catch(async (err) => {
      await writeResult(process.env.EDU_SELF_TEST_OUT, { ok: false, steps: [{ name: 'lỗi', ok: false, detail: String((err as Error)?.message ?? err) }] }).catch(() => undefined);
      app.exit(1);
    });
} else if (!app.requestSingleInstanceLock()) {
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
