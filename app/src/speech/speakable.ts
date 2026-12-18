// Priprema odgovora za čitanje naglas (čista logika): tekst bez markdown oznaka, koda i adresa,
// jezik odgovora i podjela na dijelove koje glas telefona može primiti.
import type { Language } from '@/i18n';

export type SpeechLang = Language;

export function toSpeakable(markdown: string): string {
  return (
    markdown
      // Blokovi koda (i kartica rezultata "match") se ne čitaju.
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      // Slika ostaje bez teksta, a od linka se čita samo natpis.
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      // Oznake izvora [1] i gole adrese.
      .replace(/\[\d+\]/g, '')
      .replace(/https?:\/\/\S+/g, ' ')
      .split('\n')
      .map((line) => {
        let l = line.trim();
        // Linija koja dijeli zaglavlje tabele ili vodoravna crta.
        if (/^[|\s:-]+$/.test(l) && l.includes('-')) return '';
        l = l.replace(/^#{1,6}\s+/, '').replace(/^>\s*/, '').replace(/^[-*+]\s+/, '');
        // Red tabele: ćelije se čitaju kao nabrajanje.
        if (l.startsWith('|')) l = l.split('|').map((c) => c.trim()).filter(Boolean).join(', ');
        l = l.replace(/[*_`~]+/g, '');
        // Kraj reda bez interpunkcije dobija tačku, da glas napravi pauzu.
        return l !== '' && !/[.!?:;,]$/.test(l) ? `${l}.` : l;
      })
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const WORDS: Record<SpeechLang, string[]> = {
  bs: ['je', 'da', 'se', 'što', 'sam', 'nije', 'ali', 'ili', 'kako', 'koji', 'koja', 'ovo', 'ima', 'može', 'li', 'šta', 'gdje', 'samo', 'sada', 'su', 'za', 'od', 'na', 'će'],
  it: ['il', 'la', 'che', 'di', 'non', 'per', 'sono', 'della', 'una', 'come', 'cosa', 'questo', 'anche', 'sei', 'ciao', 'grazie', 'è', 'gli', 'nel', 'con'],
  en: ['the', 'and', 'is', 'are', 'what', 'how', 'you', 'to', 'of', 'can', 'please', 'with', 'this', 'it', 'be', 'for'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ich', 'du', 'wie', 'was', 'ein', 'eine', 'mit', 'auf', 'bitte', 'es', 'sind', 'für'],
};

// Jezik odgovora po čestim riječima; bez dovoljno pogodaka uzima se jezik aplikacije.
export function detectSpeechLang(text: string, fallback: SpeechLang): SpeechLang {
  const tokens = text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  let best = fallback;
  let bestHits = 1;
  for (const lang of Object.keys(WORDS) as SpeechLang[]) {
    const set = new Set(WORDS[lang]);
    const hits = tokens.filter((w) => set.has(w)).length;
    if (hits > bestHits) {
      best = lang;
      bestHits = hits;
    }
  }
  return best;
}

// Dijelovi do "max" znakova, po rečenicama (Android ima granicu po jednom čitanju).
export function chunkText(text: string, max = 3000): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
    const cut = sentence > 0 ? sentence + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== '') out.push(rest);
  return out;
}

export interface VoiceInfo {
  identifier: string;
  language: string;
  quality?: string;
}

// Koji jezici glasa odgovaraju jeziku odgovora, redom. Bez bosanskog glasa čita hrvatski ili srpski.
const VOICE_LANGS: Record<SpeechLang, string[]> = { bs: ['bs', 'hr', 'sr'], it: ['it'], en: ['en'], de: ['de'] };
// Uobičajena varijanta ima prednost (npr. it-IT ispred it-CH).
const PREFERRED: Record<string, string[]> = { it: ['it-it'], en: ['en-us', 'en-gb'], de: ['de-de'] };

// Glas na uređaju za jezik, ili null. Glasovi koji šalju tekst na internet ("network") se ne biraju.
export function pickVoice<T extends VoiceInfo>(voices: T[], lang: SpeechLang): T | null {
  const local = voices.filter((v) => !/network/i.test(v.identifier));
  for (const prefix of VOICE_LANGS[lang]) {
    const matches = local.filter((v) => v.language.toLowerCase().replace('_', '-').split('-')[0] === prefix);
    if (matches.length === 0) continue;
    const score = (v: VoiceInfo) =>
      (v.quality === 'Enhanced' ? 4 : 0) +
      (PREFERRED[prefix]?.includes(v.language.toLowerCase().replace('_', '-')) ? 2 : 0) -
      // Šaljivi i robotski glasovi na iOS-u idu zadnji.
      (/eloquence|speech\.synthesis/i.test(v.identifier) ? 8 : 0);
    return [...matches].sort((a, b) => score(b) - score(a))[0];
  }
  return null;
}
