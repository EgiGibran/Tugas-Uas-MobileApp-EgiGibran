import type { ThemePreference } from '../types';

const key = 'taskflow.theme';
type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export async function readTheme(storage: Storage): Promise<ThemePreference> {
  const mode = await storage.getItem(key);
  return mode === 'light' || mode === 'dark' ? mode : 'system';
}

export async function saveTheme(storage: Storage, mode: ThemePreference) {
  await storage.setItem(key, mode);
  return mode;
}

export function isDarkTheme(mode: ThemePreference, system: string | null | undefined) {
  return mode === 'system' ? system === 'dark' : mode === 'dark';
}
