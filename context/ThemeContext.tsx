import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import { themes } from '@/constants/theme';
import type { ThemePreference } from '@/types';
import { isDarkTheme, readTheme, saveTheme } from '@/lib/theme';

type ThemeValue = {
  colors: typeof themes.light;
  dark: boolean;
  preference: ThemePreference;
  setPreference: (mode: ThemePreference) => Promise<void>;
};
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [preference, setMode] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    readTheme(AsyncStorage).then(mode => {
      if (active) setMode(mode);
    }).catch(() => {
      // Keep the system default if device storage is unavailable.
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function setPreference(mode: ThemePreference) {
    setMode(await saveTheme(AsyncStorage, mode));
  }

  const dark = isDarkTheme(preference, system);
  const colors = dark ? themes.dark : themes.light;
  return (
    <ThemeContext.Provider value={{ colors, dark, preference, setPreference }}>
      {ready && children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('ThemeProvider is missing');
  return value;
}
