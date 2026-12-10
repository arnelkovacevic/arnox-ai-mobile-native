// Ograničenja web pretrage: budžet po odgovoru (broj pretraga i čitanja, ukupno vrijeme), keš sa rokom trajanja,
// neutralizacija teksta izvora i skraćivanje izvoda, te registar kodova grešaka koje dobija model.
import type { SearchHit } from './search.js';

// Po odgovoru modela: pretrage i otvaranja stranica nisu ograničene brojem (vrijeme i minutni limit ostaju).
export const WEB_ANSWER_MAX_SEARCHES = Number.POSITIVE_INFINITY;
export const WEB_ANSWER_MAX_FETCHES = Number.POSITIVE_INFINITY;
export const WEB_ANSWER_BUDGET_MS = 30_000;
// Keš rezultata: 10 minuta, najviše 200 unosa.
export const WEB_CACHE_TTL_MS = 10 * 60_000;
export const WEB_CACHE_MAX_ENTRIES = 200;
// Ograničenje po korisniku: najviše 10 web poziva u minuti.
export const WEB_RATE_PER_MINUTE = 10;
// Ukupan tekst izvoda u jednom rezultatu pretrage (da model ne dobije previše podataka).
export const WEB_SNIPPETS_MAX_CHARS = 1500;

// Budžet jednog odgovora. Pravi se za svaki zahtjev, pa se ne prenosi između odgovora.
// Vrijeme se broji SAMO za web pozive (spend), ne za model: model može da troši i po minut prije prvog poziva alata.
export class WebBudget {
  private searches = 0;
  private fetches = 0;
  private spentMs = 0;

  constructor(
    private readonly maxSearches = WEB_ANSWER_MAX_SEARCHES,
    private readonly maxFetches = WEB_ANSWER_MAX_FETCHES,
    private readonly budgetMs = WEB_ANSWER_BUDGET_MS
  ) {}

  // Dodaje utrošeno vrijeme web poziva (ms).
  spend(ms: number): void {
    this.spentMs += Math.max(0, ms);
  }

  // Vraća true i troši pokušaj ako ima mjesta za pretragu.
  takeSearch(): boolean {
    if (this.searches >= this.maxSearches) return false;
    this.searches += 1;
    return true;
  }

  takeFetch(): boolean {
    if (this.fetches >= this.maxFetches) return false;
    this.fetches += 1;
    return true;
  }

  // Preostalo vrijeme web poziva u ovom odgovoru (ms); 0 kad je isteklo.
  timeLeftMs(): number {
    return Math.max(0, this.budgetMs - this.spentMs);
  }
}

// Keš sa rokom trajanja. Kad pun, izbacuje se najstariji unos.
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs = WEB_CACHE_TTL_MS,
    private readonly maxEntries = WEB_CACHE_MAX_ENTRIES,
    private readonly now: () => number = () => Date.now()
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  size(): number {
    return this.entries.size;
  }
}

// Tekst izvora je PODATAK: uklanjaju se kontrolni znakovi, a niz "===" (granice koje koristi uputa) se neutralizuje.
export function neutralizeText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/={3,}/g, '= = =');
}

// Izvodi se skraćuju tako da ukupan tekst ne prijeđe budžet znakova.
export function capSnippets(hits: SearchHit[], maxChars = WEB_SNIPPETS_MAX_CHARS): SearchHit[] {
  let used = 0;
  return hits.map((h) => {
    const room = Math.max(0, maxChars - used);
    const snippet = h.snippet.slice(0, room);
    used += snippet.length;
    return { ...h, snippet };
  });
}

// Kodovi grešaka koje dobija model (ne izmišlja odgovor kad je ovo vraćeno).
export const WEB_ERROR_CODES = [
  'web_provider_failed', // pretraživač nije vratio očekivanu stranicu (npr. captcha) ili mreža ne radi
  'web_timeout', // istekao budžet vremena ili zahtjev
  'web_no_results', // pretraga je uspjela, ali nema rezultata
  'web_budget_exceeded', // u ovom odgovoru je iskorišten broj pretraga ili čitanja
  'web_rate_limited', // previše web poziva u minuti
  'web_blocked', // adresa nije javna ili nije dozvoljena (zaštita od SSRF-a)
  'web_failed', // ostalo
] as const;
export type WebErrorCode = (typeof WEB_ERROR_CODES)[number];

// Interna greška -> kod za model.
export function toWebErrorCode(code: string): WebErrorCode {
  if (code.startsWith('blocked')) return 'web_blocked';
  switch (code) {
    case 'search_unavailable':
      return 'web_provider_failed';
    case 'timeout':
    case 'aborted':
      return 'web_timeout';
    default:
      return 'web_failed';
  }
}
