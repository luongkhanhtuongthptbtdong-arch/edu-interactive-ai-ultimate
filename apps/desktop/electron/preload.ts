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
  },
  onSessionChanged: on('session:changed'),
  onLicenseChanged: on('license:changed'),
});
