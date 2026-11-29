// Tema aplikacije: Sistem / Svijetla / Tamna. Izbor se čuva u settings tabeli.
// ThemeProvider mora biti unutar SQLiteProvider-a (izbor se čita iz keša postavki).
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette } from '@/constants/tokens';
import { getAppearance, setAppearance, type AppearanceMode } from '@/storage/settings';

export type ResolvedScheme = 'light' | 'dark';

export interface ThemeApi {
  mode: AppearanceMode;
  scheme: ResolvedScheme;
  colors: Palette;
  setMode: (mode: AppearanceMode) => void;
}

const ThemeContext = createContext<ThemeApi | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<AppearanceMode>(() => getAppearance());

  const scheme: ResolvedScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;

  const value = useMemo<ThemeApi>(
    () => ({
      mode,
      scheme,
      colors: palettes[scheme],
      setMode: (next) => {
        setAppearance(next);
        setModeState(next);
      },
    }),
    [mode, scheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeApi {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme mora biti unutar ThemeProvider-a');
  return ctx;
}
