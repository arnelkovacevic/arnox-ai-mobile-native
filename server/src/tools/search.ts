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

// Brave Search API (plaćeni prepaid, uz besplatni mjesečni kredit). Ključ ide u zaglavlju i nikad se ne ispisuje.
// Adresa je fiksna (api.search.brave.com), pa se ne prolazi kroz provjeru javnih adresa kao stranice.
// onRequest se zove za svaki poziv prema Brave-u (za brojač potrošnje), prije slanja.
export function braveSearch(apiKey: string, onRequest?: () => void): SearchProvider {
  return {
    name: 'brave-search',
    async search(query, _net, signal, freshness) {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', String(SEARCH_MAX_RESULTS));
      // Naš w (zadnja sedmica) je pw, a m (zadnji mjesec) je pm u Brave-u.
      if (freshness) url.searchParams.set('freshness', freshness === 'w' ? 'pw' : 'pm');
      onRequest?.();
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
        signal,
      });
      if (!res.ok) {
        // Samo HTTP status i tehnička polja greške (type, code, loc). Bez poruke, ključa i upita.
        const body = await res.text().catch(() => '');
        const fields = [...body.matchAll(/"(type|code|loc)"\s*:\s*("[^"]{0,80}"|\[[^\]]{0,160}\])/g)].map((m) => `${m[1]}=${m[2]}`);
        console.log(`WEB brave_http_status ${res.status}${fields.length ? ' ' + fields.slice(0, 6).join(' ') : ''}`);
        throw new WebError('search_unavailable');
      }
      const data = (await res.json()) as { web?: { results?: { title?: string; url?: string; description?: string }[] } };
      const hits: SearchHit[] = [];
      for (const r of data.web?.results ?? []) {
        if (!r.url || !r.title) continue;
        let target: URL;
        try {
          target = parseHttpUrl(r.url);
        } catch {
          continue;
        }
        hits.push({
          title: r.title.replace(/<[^>]+>/g, '').slice(0, 200),
          url: target.toString(),
          domain: domainOf(target),
          // Brave u opisu vraća oznake <strong>; uklanjaju se.
          snippet: (r.description ?? '').replace(/<[^>]+>/g, '').slice(0, SNIPPET_MAX_CHARS),
        });
        if (hits.length >= SEARCH_MAX_RESULTS) break;
      }
      return hits;
    },
  };
}

export const duckDuckGo: SearchProvider = {
  name: 'duckduckgo-html',
  async search(query, net, signal, freshness) {
    const url = new URL('https://html.duckduckgo.com/html/');
    url.searchParams.set('q', query);
    if (freshness) url.searchParams.set('df', freshness);
    // Ako pretraživač vrati status različit od 200 (npr. 202 kad traži provjeru), to je greška pretraživača,
    // a ne "nema rezultata". Tako model dobija jasan kod web_provider_failed umjesto generičkog web_failed.
    const page = await fetchPage(url.toString(), net, signal).catch((err: unknown) => {
      if (err instanceof WebError && err.code === 'http_status') throw new WebError('search_unavailable');
      throw err;
    });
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
