// ARX kod za povezivanje: nosi SAMO adresu servera (nikad tajnu, lozinku, token ni podatke o korisnicima).
// Oblik: ARX-XXXX-XXXX-XXXX-XXXX-XXXX-CCCC. Tijelo je adresa (UTF-8) kodirana Crockford base32 abecedom
// (bez I, L, O, U), a CCCC su prva 4 znaka base32 od sha256 tijela (hvata greške pri kucanju).
// Dekodiranje ne razlikuje velika i mala slova, a crtice i razmaci se ignorišu. Ista logika je u app/src/startup/pairing-code.ts.
import { createHash } from 'node:crypto';

export const PAIRING_FORMAT_VERSION = 1;
export const PAIRING_PREFIX = 'ARX';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHECK_LENGTH = 4;

export type PairingDecodeReason = 'prefix' | 'alphabet' | 'checksum' | 'empty' | 'address';
export type PairingDecodeResult = { ok: true; url: string } | { ok: false; reason: PairingDecodeReason };

// Crockford base32 bez paddinga.
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// Dekodiranje base32: O se čita kao 0, I i L kao 1 (kao u Crockford specifikaciji). Nepoznat znak vraća null.
export function base32Decode(text: string): Uint8Array | null {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const raw of text) {
    const ch = raw === 'O' ? '0' : raw === 'I' || raw === 'L' ? '1' : raw;
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(bytes);
}

// Kontrolna suma: prva 4 znaka base32 od sha256 ASCII tijela (tijelo je već samo znakovi abecede).
export function checksumOf(body: string): string {
  const digest = createHash('sha256').update(body, 'utf8').digest();
  return base32Encode(digest).slice(0, CHECK_LENGTH);
}

// Kod za adresu servera (npr. "http://203.0.113.10:8787"). Adresa se ovdje ne provjerava: to radi konfiguracija.
export function encodePairingCode(serverUrl: string): string {
  const body = base32Encode(new TextEncoder().encode(serverUrl));
  const groups = body.match(/.{1,4}/g) ?? [];
  return [PAIRING_PREFIX, ...groups, checksumOf(body)].join('-');
}

// Dekodiranje kao u aplikaciji: bez razlike velikih i malih slova, crtice i razmaci se ignorišu.
export function decodePairingCode(raw: string): PairingDecodeResult {
  const compact = raw.replace(/[\s-]+/g, '').toUpperCase();
  if (compact.length === 0) return { ok: false, reason: 'empty' };
  if (!compact.startsWith(PAIRING_PREFIX)) return { ok: false, reason: 'prefix' };
  const rest = compact.slice(PAIRING_PREFIX.length);
  if (rest.length <= CHECK_LENGTH) return { ok: false, reason: 'checksum' };
  const body = rest.slice(0, -CHECK_LENGTH);
  const check = rest.slice(-CHECK_LENGTH);
  // O, I i L se čitaju kao 0 i 1 (ne pojavljuju se u abecedi, pa su to tipfeleri); ostalo mora biti u abecedi.
  const normalizedBody = body.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]+$/.test(normalizedBody)) return { ok: false, reason: 'alphabet' };
  if (checksumOf(normalizedBody) !== check) return { ok: false, reason: 'checksum' };
  const bytes = base32Decode(normalizedBody);
  if (!bytes || bytes.length === 0) return { ok: false, reason: 'address' };
  const url = new TextDecoder().decode(bytes);
  return { ok: true, url };
}
