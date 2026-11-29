// Dohvat stranica za alat web_search. Svaka adresa (i svaki redirect) prolazi kroz provjeru,
// a veza ide na PROVJERENU IP adresu, ne ponovo na ime hosta (DNS ne može promijeniti odgovor).
import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { bareHost, isBlockedAddress, parseHttpUrl, WebError } from '../net/guard.js';

export const WEB_TIMEOUT_MS = 10_000;
export const WEB_MAX_BYTES = 1_000_000;
export const WEB_MAX_REDIRECTS = 3;

export interface Pinned {
  address: string;
  family: 4 | 6;
}

export interface RawResponse {
  status: number;
  location?: string;
  contentType: string;
  // Tijelo se čita samo za status 200 (ostalo je null).
  body: Buffer | null;
}

// Mrežne operacije su odvojene da bi se testirale bez mreže.
export interface NetDeps {
  resolve(host: string): Promise<string[]>;
  send(url: URL, pin: Pinned, signal: AbortSignal): Promise<RawResponse>;
}

// Stvarna implementacija: DNS i HTTP(S) s vezom na provjerenu adresu.
export const realNet: NetDeps = {
  async resolve(host) {
    const addresses = await lookup(host, { all: true, verbatim: true });
    return addresses.map((a) => a.address);
  },
  send(url, pin, signal) {
    return new Promise<RawResponse>((resolve, reject) => {
      const doRequest = url.protocol === 'https:' ? httpsRequest : httpRequest;
      const options = {
        method: 'GET',
        signal,
        headers: {
          'User-Agent': 'ArnoxAI-Mob/0.1',
          Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1',
          'Accept-Language': 'bs,en;q=0.8',
        },
        // Veza ide na adresu koju smo provjerili; SNI i provjera certifikata ostaju na imenu hosta.
        lookup: (_host: string, opts: { all?: boolean }, cb: (...args: unknown[]) => void) => {
          if (opts && opts.all) cb(null, [{ address: pin.address, family: pin.family }]);
          else cb(null, pin.address, pin.family);
        },
      } as unknown as RequestOptions;

      const req = doRequest(url, options, (res: IncomingMessage) => {
        const status = res.statusCode ?? 0;
        const contentType = (res.headers['content-type'] ?? '').toLowerCase();
        const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
        if (status !== 200) {
          res.resume();
          resolve({ status, location, contentType, body: null });
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        let tooLarge = false;
        res.on('data', (chunk: Buffer) => {
          if (tooLarge) return;
          total += chunk.length;
          if (total > WEB_MAX_BYTES) {
            tooLarge = true;
            req.destroy();
            reject(new WebError('too_large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (!tooLarge) resolve({ status, location, contentType, body: Buffer.concat(chunks) });
        });
        res.on('error', () => reject(new WebError('network')));
      });
      req.on('error', () => reject(new WebError(signal.aborted ? 'timeout' : 'network')));
      req.end();
    });
  },
};

// Provjera jedne adrese: sve adrese hosta moraju biti javne. Vraća adresu za povezivanje.
export async function checkTarget(url: URL, net: NetDeps): Promise<Pinned> {
  const host = bareHost(url);
  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    try {
      addresses = await net.resolve(host);
    } catch {
      throw new WebError('dns_failed');
    }
    if (addresses.length === 0) throw new WebError('dns_failed');
  }
  const blocked = addresses.filter((a) => isBlockedAddress(a)).length;
  if (blocked > 0) throw new WebError('blocked_address', { blocked });
  const address = addresses[0];
  return { address, family: isIP(address) === 6 ? 6 : 4 };
}

// Pretvara bajtove u tekst prema charset-u iz zaglavlja (zadano utf-8).
export function decodeBody(body: Buffer, contentType: string): string {
  const charset = /charset=["']?([^;"'\s]+)/i.exec(contentType)?.[1];
  if (charset) {
    try {
      return new TextDecoder(charset).decode(body);
    } catch {
      // Nepoznat charset: pada na utf-8.
    }
  }
  return new TextDecoder('utf-8').decode(body);
}

export interface PageResult {
  finalUrl: URL;
  contentType: 'text/html' | 'text/plain';
  body: string;
}

// Dohvata stranicu uz provjeru svakog koraka i najviše WEB_MAX_REDIRECTS redirecta.
export async function fetchPage(raw: string, net: NetDeps, signal: AbortSignal): Promise<PageResult> {
  let current = parseHttpUrl(raw);
  for (let hop = 0; ; hop++) {
    if (signal.aborted) throw new WebError('timeout');
    const pin = await checkTarget(current, net);
    const res = await net.send(current, pin, signal);
    if (res.status >= 300 && res.status < 400 && res.location) {
      if (hop >= WEB_MAX_REDIRECTS) throw new WebError('too_many_redirects');
      let next: string;
      try {
        next = new URL(res.location, current).toString();
      } catch {
        throw new WebError('invalid_url');
      }
      current = parseHttpUrl(next);
      continue;
    }
    if (res.status !== 200 || res.body === null) throw new WebError('http_status', { status: res.status });
    const mime = res.contentType.split(';')[0].trim();
    if (mime !== 'text/html' && mime !== 'text/plain') throw new WebError('unsupported_content');
    return { finalUrl: current, contentType: mime, body: decodeBody(res.body, res.contentType) };
  }
}
