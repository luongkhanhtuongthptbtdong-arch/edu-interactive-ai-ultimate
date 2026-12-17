import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const on = (channel: string) => (cb: (payload: unknown) => void) => {
  const listener = (_e: IpcRendererEvent, payload: unknown) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

/** API tối thiểu cho renderer. Không lộ ipcRenderer, Node.js hay token. */
contextBridge.exposeInMainWorld('edu', {
  appInfo: () => ipcRenderer.invoke('app:info'),
  setServerUrl: (url: string) => ipcRenderer.invoke('settings:setServerUrl', url),
  serverHealth: () => ipcRenderer.invoke('server:health'),
  latestVersion: () => ipcRenderer.invoke('server:latestVersion'),
  session: () => ipcRenderer.invoke('auth:session'),
  login: (email: string, password: string) => ipcRenderer.invoke('auth:login', email, password),
  register: (input: unknown) => ipcRenderer.invoke('auth:register', input),
  logout: () => ipcRenderer.invoke('auth:logout'),
  request: (method: string, path: string, body?: unknown) => ipcRenderer.invoke('api:request', method, path, body),
  licenseState: () => ipcRenderer.invoke('license:state'),
  licenseCheckIn: () => ipcRenderer.invoke('license:checkIn'),
  activateLicense: (key: string) => ipcRenderer.invoke('license:activate', key),
  getPref: (key: string) => ipcRenderer.invoke('prefs:get', key),
  setPref: (key: string, value: unknown) => ipcRenderer.invoke('prefs:set', key, value),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  pickAndExtractDocument: () => ipcRenderer.invoke('docs:pickAndExtract'),
  lessons: {
    list: () => ipcRenderer.invoke('lessons:list'),
    get: (id: string) => ipcRenderer.invoke('lessons:get', id),
    save: (input: unknown) => ipcRenderer.invoke('lessons:save', input),
    delete: (id: string) => ipcRenderer.invoke('lessons:delete', id),
  },
  questions: {
    list: (filter?: unknown) => ipcRenderer.invoke('questions:list', filter),
    facets: () => ipcRenderer.invoke('questions:facets'),
    save: (items: unknown) => ipcRenderer.invoke('questions:save', items),
    delete: (ids: string[]) => ipcRenderer.invoke('questions:delete', ids),
    exportFile: (filter?: unknown) => ipcRenderer.invoke('questions:export', filter),
    importFile: () => ipcRenderer.invoke('questions:import'),
    stats: (subject: string, grade: number) => ipcRenderer.invoke('questions:stats', subject, grade),
  },
  decks: {
    list: () => ipcRenderer.invoke('decks:list'),
    get: (id: string) => ipcRenderer.invoke('decks:get', id),
    save: (id: string | null, deck: unknown) => ipcRenderer.invoke('decks:save', id, deck),
    delete: (id: string) => ipcRenderer.invoke('decks:delete', id),
    fromLesson: (lessonId: string) => ipcRenderer.invoke('decks:fromLesson', lessonId),
    image: (libraryId: string) => ipcRenderer.invoke('slides:image', libraryId),
    exportPptx: (deck: unknown) => ipcRenderer.invoke('decks:exportPptx', deck),
    exportPdf: (deck: unknown) => ipcRenderer.invoke('decks:exportPdf', deck),
  },
  scorm: {
    build: (input: unknown) => ipcRenderer.invoke('scorm:build', input),
  },
  exports: {
    examPlan: (input: unknown) => ipcRenderer.invoke('export:examPlan', input),
    examBuild: (input: unknown) => ipcRenderer.invoke('export:examBuild', input),
    lesson: (id: string, format: 'docx' | 'pdf' | 'html') => ipcRenderer.invoke('export:lesson', id, format),
    open: (path: string) => ipcRenderer.invoke('export:open', path),
    reveal: (path: string) => ipcRenderer.invoke('export:reveal', path),
  },
  library: {
    list: (filter?: unknown) => ipcRenderer.invoke('library:list', filter),
    facets: () => ipcRenderer.invoke('library:facets'),
    get: (id: string) => ipcRenderer.invoke('library:get', id),
    importFiles: (meta?: unknown) => ipcRenderer.invoke('library:import', meta),
    update: (id: string, meta: unknown) => ipcRenderer.invoke('library:update', id, meta),
    setText: (id: string, text: string) => ipcRenderer.invoke('library:setText', id, text),
    delete: (id: string) => ipcRenderer.invoke('library:delete', id),
    open: (id: string) => ipcRenderer.invoke('library:open', id),
    reveal: (id: string) => ipcRenderer.invoke('library:reveal', id),
    saveCopy: (id: string) => ipcRenderer.invoke('library:saveCopy', id),
    asSource: (id: string) => ipcRenderer.invoke('library:asSource', id),
  },
  scan: {
    ocrStatus: () => ipcRenderer.invoke('ocr:status'),
    pickImage: () => ipcRenderer.invoke('images:pick'),
    imageFromLibrary: (id: string) => ipcRenderer.invoke('images:fromLibrary', id),
    recognize: (imageId: string, langs: string[]) => ipcRenderer.invoke('ocr:recognize', imageId, langs),
    imageProblem: (imageId: string, opts: unknown) => ipcRenderer.invoke('scan:imageProblem', imageId, opts),
    saveToLibrary: (imageId: string, text: string, meta?: unknown) => ipcRenderer.invoke('scan:saveToLibrary', imageId, text, meta),
  },
  saveExport: (kind: 'svg' | 'png' | 'txt' | 'csv', name: string, data: string) => ipcRenderer.invoke('files:saveExport', kind, name, data),
  live: {
    watch: (sessionId: string | null) => ipcRenderer.invoke('live:watch', sessionId),
    exportCsv: (sessionId: string, name: string) => ipcRenderer.invoke('live:exportCsv', sessionId, name),
    onEvent: on('live:event'),
    onStatus: on('live:status'),
  },
  onSessionChanged: on('session:changed'),
  onLicenseChanged: on('license:changed'),
});
