// Pretraga na webu. Jedna implementacija (DuckDuckGo HTML) iza interfejsa SearchProvider,
// da se kasnije lako zamijeni (SearXNG, Brave API uz ključ u .env).
import { bareHost, parseHttpUrl, WebError } from '../net/guard.js';
import { fetchPage, type NetDeps } from './web-fetch.js';
import { parseDuckDuckGo } from './html-text.js';

export const SEARCH_MAX_RESULTS = 5;
export const SNIPPET_MAX_CHARS = 300;

export interface SearchHit {
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

// Svježina rezultata: w = zadnja sedmica, m = zadnji mjesec (DuckDuckGo parametar df).
export type Freshness = 'w' | 'm';

export interface SearchProvider {
  readonly name: string;
  search(query: string, net: NetDeps, signal: AbortSignal, freshness?: Freshness): Promise<SearchHit[]>;
}

// Vijesti, rezultati, vrijeme i cijene se mijenjaju brzo: traže se rezultati zadnje sedmice. Ostalo: zadnji mjesec.
// "kurs" sam po sebi znači i predmet (npr. "kurs njemačkog"), zato se traži uz valutu.
const FRESH_WEEK = /vijest|novost|news|rezultat|utakmic|liga|vrijeme|prognoz|weather|kurs\s+(eur|dolar|franak|kun|usd)|cijen|price|score|danas|sutra|sada|najnov|latest|today|tonight/i;
export function freshnessFor(query: string): Freshness {
  return FRESH_WEEK.test(query) ? 'w' : 'm';
}

// Adresa rezultata je često omotač: //duckduckgo.com/l/?uddg=<stvarna adresa>.
function realLink(href: string): string | null {
  if (href === '') return null;
  const absolute = href.startsWith('//') ? `https:${href}` : href;
  if (/duckduckgo\.com\/l\//.test(absolute)) {
    try {
      return new URL(absolute).searchParams.get('uddg');
    } catch {
      return null;
    }
  }
  return absolute;
}

export function domainOf(url: URL): string {
  return bareHost(url).replace(/^www\./, '');
}

export const duckDuckGo: SearchProvider = {
  name: 'duckduckgo-html',
  async search(query, net, signal, freshness) {
    const url = new URL('https://html.duckduckgo.com/html/');
    url.searchParams.set('q', query);
    if (freshness) url.searchParams.set('df', freshness);
    const page = await fetchPage(url.toString(), net, signal);
    const raw = parseDuckDuckGo(page.body);
    // Stranica nema očekivanu strukturu (npr. provjera robota): to nije "nema rezultata".
    if (raw === null) throw new WebError('search_unavailable');
    const hits: SearchHit[] = [];
    for (const r of raw) {
      const link = realLink(r.href);
      if (!link) continue;
      let target: URL;
      try {
        target = parseHttpUrl(link);
      } catch {
        continue;
      }
      hits.push({
        title: r.title.slice(0, 200),
        url: target.toString(),
        domain: domainOf(target),
        snippet: r.snippet.slice(0, SNIPPET_MAX_CHARS),
      });
      if (hits.length >= SEARCH_MAX_RESULTS) break;
    }
    return hits;
  },
};
