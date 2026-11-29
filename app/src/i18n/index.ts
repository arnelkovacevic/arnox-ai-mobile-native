// Prijevodi: JSON fajlovi u src/i18n/locales (bs, en, it, de). Ključevi su iz bs.json (glavni jezik).
// t(key) čita trenutni jezik. Komponente koriste useI18n() da bi se ponovo iscrtale kad se jezik promijeni.
import { createContext, createElement, useContext, useMemo, useState, type ReactNode } from 'react';
import bs from './locales/bs.json';
import en from './locales/en.json';
import it from './locales/it.json';
import de from './locales/de.json';
import { getLanguage, setLanguage as persistLanguage } from '@/storage/settings';

export type Language = 'bs' | 'en' | 'it' | 'de';
export const LANGUAGES: Language[] = ['bs', 'en', 'it', 'de'];

export type TKey = keyof typeof bs;
type Dictionary = Record<string, string | string[]>;

const dictionaries: Record<Language, Dictionary> = { bs, en, it, de };
let current: Language = 'bs';

export function setCurrentLanguage(lang: Language): void {
  current = lang;
}

export function getCurrentLanguage(): Language {
  return current;
}

// Vraća tekst za ključ u trenutnom jeziku. Ako prijevod fali, koristi bosanski.
// {naziv} u tekstu zamjenjuje se vrijednostima iz vars.
export function t(key: TKey, vars?: Record<string, string | number>): string {
  const raw = dictionaries[current][key] ?? bs[key];
  let text = Array.isArray(raw) ? raw.join(' ') : String(raw);
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replace(`{${name}}`, String(value));
    }
  }
  return text;
}

// Lista (npr. introTitles) u trenutnom jeziku.
export function tList(key: TKey): string[] {
  const raw = dictionaries[current][key] ?? bs[key];
  return Array.isArray(raw) ? raw : [String(raw)];
}

interface I18nApi {
  lang: Language;
  setLanguage: (lang: Language) => void;
  t: typeof t;
  tList: typeof tList;
}

const I18nContext = createContext<I18nApi | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(() => {
    const stored = getLanguage();
    setCurrentLanguage(stored);
    return stored;
  });

  const value = useMemo<I18nApi>(
    () => ({
      lang,
      setLanguage: (next) => {
        setCurrentLanguage(next);
        persistLanguage(next);
        setLang(next);
      },
      t,
      tList,
    }),
    [lang]
  );

  return createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nApi {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n mora biti unutar I18nProvider-a');
  return ctx;
}
