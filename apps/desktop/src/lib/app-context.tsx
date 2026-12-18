import { createContext, useContext } from 'react';
import type { PublicUser } from '@edu/shared';
import type { AppInfo, LicenseState } from './bridge';

export interface AppCtx {
  user: PublicUser;
  info: AppInfo;
  license: LicenseState;
  setLicense: (s: LicenseState) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  logout: () => Promise<void>;
  /** Mở lại màn hình chọn cách dùng (trên máy này / máy chủ của trường). */
  changeMode: () => void;
}

export const AppContext = createContext<AppCtx | null>(null);
export const useApp = () => {
  const c = useContext(AppContext);
  if (!c) throw new Error('AppContext chưa được khởi tạo');
  return c;
};
