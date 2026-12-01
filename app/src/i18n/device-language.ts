// Jezik telefona -> jezik aplikacije (čista logika, testira se u Jestu).
// Bosanski, hrvatski i srpski idu na bosanski. Italijanski, njemački i engleski na svoj jezik.
// Svaki drugi jezik (npr. francuski) ide na engleski.
export type AppLanguage = 'bs' | 'en' | 'it' | 'de';

// Jezik sa servera primjenjuje se samo kad je korisnik ručno izabrao jezik (flag na serveru, language_chosen).
// Bez toga važi jezik telefona, pa zadana vrijednost servera ("bs") ne prebacuje aplikaciju.
export function serverLanguageApplies(languageChosen: boolean): boolean {
  return languageChosen;
}

export function languageFromDevice(languageCode: string | null | undefined): AppLanguage {
  switch ((languageCode ?? '').toLowerCase()) {
    case 'bs':
    case 'hr':
    case 'sr':
      return 'bs';
    case 'it':
      return 'it';
    case 'de':
      return 'de';
    default:
      return 'en';
  }
}
