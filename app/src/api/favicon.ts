// Ikone izvora preko servera (GET /favicon/<domena>). Zahtjev ide samo na adresu servera, uz sesiju.
// Ikona se vraća kao data-URI, pa radi isto na svim platformama. Neuspjeh je null (prikazuju se inicijale).
import { loadToken } from '@/storage/token';
import { getServerUrl } from '@/storage/settings';

const TIMEOUT_MS = 8000;
const cache = new Map<string, Promise<string | null>>();
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Base64 kodiranje bajtova (ikone su male, do 64 KB).
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    out += i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? ALPHABET[n & 63] : '=';
  }
  return out;
}

async function load(domain: string): Promise<string | null> {
  const base = getServerUrl();
  const token = await loadToken().catch(() => null);
  if (!base || !token) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/favicon/${encodeURIComponent(domain)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/png';
    const bytes = new Uint8Array(await res.arrayBuffer());
    return `data:${type};base64,${toBase64(bytes)}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Jedan dohvat po domeni (i neuspjeh se pamti dok je aplikacija otvorena).
export function fetchSourceIcon(domain: string): Promise<string | null> {
  const key = domain.toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  const pending = load(key);
  cache.set(key, pending);
  return pending;
}
