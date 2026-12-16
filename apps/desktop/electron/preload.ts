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
  onSessionChanged: on('session:changed'),
  onLicenseChanged: on('license:changed'),
});
