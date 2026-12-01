// Ikone izvora (favicon) za klijenta. Server skida /favicon.ico sa domene izvora, uz istu SSRF zaštitu
// kao za pretragu (svaka adresa i svaki redirect se provjeravaju, veza ide na provjerenu IP adresu).
// Rezultat (i neuspjeh) pamti se u memoriji. Klijent nikad ne šalje zahtjeve sajtovima direktno.
import { isIP } from 'node:net';
import { parseHttpUrl } from '../net/guard.js';
import { checkTarget, WEB_MAX_REDIRECTS, WEB_TIMEOUT_MS, type NetDeps } from '../tools/web-fetch.js';

// Najveća dozvoljena ikona: ikone su male, a sve veće se odbacuju.
export const FAVICON_MAX_BYTES = 64 * 1024;
export const FAVICON_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const FAVICON_MISS_TTL_MS = 24 * 60 * 60 * 1000;
export const FAVICON_CACHE_MAX = 500;

// Samo rasterske slike. SVG se ne prihvata (može sadržavati skripte).
const ALLOWED_TYPES = new Map<string, string>([
  ['image/png', 'image/png'],
  ['image/x-icon', 'image/x-icon'],
  ['image/vnd.microsoft.icon', 'image/x-icon'],
  ['image/jpeg', 'image/jpeg'],
  ['image/gif', 'image/gif'],
  ['image/webp', 'image/webp'],
]);

// Ime domene: labele slova, cifre i crtice, a zadnja labela samo slova (zato IP adrese ne prolaze).
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export interface FaviconImage {
  type: string;
  body: Buffer;
}

// Vraća domenu malim slovima ili null ako nije ispravna.
export function validDomain(raw: string): string | null {
  const domain = raw.toLowerCase();
  if (isIP(domain) !== 0) return null;
  return DOMAIN_RE.test(domain) ? domain : null;
}

// Jedan dohvat: https://<domena>/favicon.ico, uz provjeru svakog koraka i ograničen broj redirecta.
export async function fetchFavicon(domain: string, net: NetDeps): Promise<FaviconImage | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEB_TIMEOUT_MS);
  try {
    let current = parseHttpUrl(`https://${domain}/favicon.ico`);
    for (let hop = 0; hop <= WEB_MAX_REDIRECTS; hop++) {
      const pin = await checkTarget(current, net);
      const res = await net.send(current, pin, controller.signal);
      if (res.status >= 300 && res.status < 400 && res.location) {
        current = new URL(res.location, current);
        if (current.protocol !== 'https:') return null;
        continue;
      }
      if (res.status !== 200 || !res.body || res.body.length === 0 || res.body.length > FAVICON_MAX_BYTES) return null;
      const type = ALLOWED_TYPES.get(res.contentType.split(';')[0].trim());
      if (!type) return null;
      return { type, body: res.body };
    }
    return null;
  } catch {
    // Greška mreže, blokirana adresa ili prevelik odgovor: ikone nema.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface CacheEntry {
  image: FaviconImage | null;
  expires: number;
}

export class FaviconService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<FaviconImage | null>>();

  constructor(
    private readonly net: NetDeps,
    private readonly now: () => number = Date.now,
  ) {}

  // Ispravna domena se dohvata jednom; istovremeni zahtjevi za istu domenu čekaju isti dohvat.
  get(domain: string): Promise<FaviconImage | null> {
    const cached = this.cache.get(domain);
    if (cached && cached.expires > this.now()) return Promise.resolve(cached.image);
    const pending = this.inflight.get(domain);
    if (pending) return pending;
    const load = this.load(domain).finally(() => this.inflight.delete(domain));
    this.inflight.set(domain, load);
    return load;
  }

  private async load(domain: string): Promise<FaviconImage | null> {
    const image = await fetchFavicon(domain, this.net);
    this.remember(domain, image);
    return image;
  }

  private remember(domain: string, image: FaviconImage | null): void {
    if (!this.cache.has(domain) && this.cache.size >= FAVICON_CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(domain, { image, expires: this.now() + (image ? FAVICON_TTL_MS : FAVICON_MISS_TTL_MS) });
  }
}
