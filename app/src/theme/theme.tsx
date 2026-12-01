// Tema aplikacije: Sistem / Svijetla / Tamna. Izbor se čuva u settings tabeli.
// ThemeProvider mora biti unutar SQLiteProvider-a (izbor se čita iz keša postavki).
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette } from '@/constants/tokens';
import { getAccentId, getAppearance, getBubble, setAccentId, setAppearance, setBubble, type AppearanceMode } from '@/storage/settings';
import { accentValue, type AccentId } from '@/theme/accents';
import { bubbleTextColor } from '@/theme/bubbles';

export type ResolvedScheme = 'light' | 'dark';

export interface ThemeApi {
  mode: AppearanceMode;
  accent: AccentId;
  setAccent: (id: AccentId) => void;
  scheme: ResolvedScheme;
  colors: Palette;
  setMode: (mode: AppearanceMode) => void;
  // Boja poruka korisnika, već razriješena u hex (null = zadana siva iz palete).
  bubble: string | null;
  // Izbor boje poruka: null = siva, 'accent' = prati boju naglaska, #RRGGBB = ručno izabrana boja.
  setBubble: (choice: string | null) => void;
}

const ThemeContext = createContext<ThemeApi | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<AppearanceMode>(() => getAppearance());
  const [accent, setAccentState] = useState<AccentId>(() => getAccentId());
  const [bubbleChoice, setBubbleChoice] = useState<string | null>(() => getBubble());

  const scheme: ResolvedScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  // Boja "accent" prati naglasak i temu (tamna ili svijetla varijanta), pa se mijenja sama.
  const bubble = bubbleChoice === 'accent' ? accentValue(accent, scheme) : bubbleChoice;

  const value = useMemo<ThemeApi>(
    () => ({
      mode,
      accent,
      setAccent: (id) => {
        setAccentId(id);
        setAccentState(id);
        // Promjena naglaska automatski postavlja i boju poruka na novi naglasak.
        setBubble('accent');
        setBubbleChoice('accent');
      },
      scheme,
      colors: {
        ...palettes[scheme],
        accent: accentValue(accent, scheme),
        ...(bubble ? { bubble, bubbleText: bubbleTextColor(bubble) } : {}),
      },
      bubble,
      setBubble: (choice) => {
        setBubble(choice);
        setBubbleChoice(choice);
      },
      setMode: (next) => {
        setAppearance(next);
        setModeState(next);
      },
    }),
    [mode, scheme, accent, bubble]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeApi {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme mora biti unutar ThemeProvider-a');
  return ctx;
}
