// Jezik odgovora: prepoznaje jezik poslednje poruke korisnika (jednostavno, po čestim riječima) i navodi ga modelu
// neposredno pred tu poruku. Uputa na početku zahtjeva je preduga i na drugom jeziku, pa modeli tada često odgovaraju na bosanskom.

export type ReplyLanguage = 'Italian' | 'Bosnian' | 'English' | 'German';

// Česte riječi po jeziku. Ako nijedan jezik nema dovoljno pogodaka, jezik se ne navodi.
const WORDS: Record<ReplyLanguage, string[]> = {
  Italian: ['il', 'la', 'che', 'di', 'non', 'per', 'sono', 'della', 'una', 'come', 'cosa', 'questo', 'anche', 'sei', 'ho', 'mi', 'ciao', 'grazie', 'dove', 'quando', 'puoi', 'è', 'sei'],
  Bosnian: ['je', 'da', 'se', 'što', 'sam', 'nije', 'ali', 'ili', 'kako', 'koji', 'koja', 'ovo', 'ima', 'može', 'mi', 'ti', 'li', 'šta', 'gdje', 'kada', 'samo', 'nas', 'sada'],
  English: ['the', 'and', 'is', 'are', 'what', 'how', 'you', 'to', 'of', 'can', 'please', 'hello', 'with', 'this', 'it', 'be'],
  German: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ich', 'du', 'wie', 'was', 'ein', 'eine', 'mit', 'auf', 'bitte', 'es', 'sind'],
};

const MIN_HITS = 2;

// Jezik teksta, ili null ako nije siguran.
export function detectReplyLanguage(text: string): ReplyLanguage | null {
  const tokens = text.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 0);
  let best: ReplyLanguage | null = null;
  let bestHits = 0;
  for (const lang of Object.keys(WORDS) as ReplyLanguage[]) {
    const set = new Set(WORDS[lang]);
    const hits = tokens.filter((w) => set.has(w)).length;
    if (hits > bestHits) {
      best = lang;
      bestHits = hits;
    }
  }
  return bestHits >= MIN_HITS ? best : null;
}

// Uputa koja ide neposredno pred poslednju poruku korisnika.
export function languageNoteFor(userText: string): string {
  const lang = detectReplyLanguage(userText);
  if (lang) return `The user's latest message is in ${lang}. Reply in ${lang} only, unless the user asks for another language.`;
  return "Reply in the same language as the user's latest message, unless the user asks for another language.";
}
