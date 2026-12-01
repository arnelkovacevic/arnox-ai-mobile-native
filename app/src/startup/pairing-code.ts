// ARX kod za povezivanje (čista logika, bez mreže; testira se u Jestu).
// Oblik: ARX-XXXX-XXXX-XXXX-XXXX-XXXX-CCCC. Tijelo je adresa servera (UTF-8) u Crockford base32 abecedi,
// a CCCC su prva 4 znaka base32 od sha256 tijela. Kod nikad ne nosi tajnu, lozinku ni token.
// Isti algoritam je na serveru (server/src/pairing-code.ts).
import { parseServerAddress } from '@/storage/backend';
import { sha256Bytes } from '@/startup/sha256';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'ARX';
const CHECK_LENGTH = 4;

export type PairingReason = 'empty' | 'prefix' | 'alphabet' | 'checksum' | 'address';
export type PairingResult = { ok: true; url: string } | { ok: false; reason: PairingReason };

// Crockford base32 bez paddinga.
export function base32Encode(bytes: number[]): string {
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

// Dekodiranje base32 (O = 0, I i L = 1). Vraća null za znak van abecede.
export function base32Decode(text: string): number[] | null {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of text) {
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
  return bytes;
}

// Kontrolna suma: prva 4 znaka base32 od sha256 tijela (ASCII znakovi tijela).
export function checksumOf(body: string): string {
  return base32Encode(sha256Bytes(body)).slice(0, CHECK_LENGTH);
}

// Dekodira ARX kod u adresu servera. Razmaci, crtice i mala slova se prihvataju. Greška nikad ne ruši aplikaciju.
export function decodePairingCode(raw: string): PairingResult {
  const compact = raw.replace(/[\s-]+/g, '').toUpperCase();
  if (compact.length === 0) return { ok: false, reason: 'empty' };
  if (!compact.startsWith(PREFIX)) return { ok: false, reason: 'prefix' };
  const rest = compact.slice(PREFIX.length);
  if (rest.length <= CHECK_LENGTH) return { ok: false, reason: 'checksum' };
  const body = rest.slice(0, -CHECK_LENGTH).replace(/O/g, '0').replace(/[IL]/g, '1');
  const check = rest.slice(-CHECK_LENGTH);
  if (!/^[0-9A-HJKMNP-TV-Z]+$/.test(body)) return { ok: false, reason: 'alphabet' };
  if (checksumOf(body) !== check) return { ok: false, reason: 'checksum' };
  const bytes = base32Decode(body);
  if (!bytes || bytes.length === 0) return { ok: false, reason: 'address' };
  // Adresa mora biti ispravan ASCII/UTF-8 tekst koji prolazi pravila za adresu servera.
  const address = parseServerAddress(decodeUtf8(bytes));
  if (!address.ok) return { ok: false, reason: 'address' };
  return { ok: true, url: address.url };
}

// Ulaz sa kamere i ručni unos koriste isto pravilo.
export function parseScannedPairingCode(rawText: string): PairingResult {
  return decodePairingCode(rawText);
}

// UTF-8 u tekst bez TextDecoder-a. Neispravni bajtovi se zamjenjuju (adresa će onda pasti na provjeri adrese).
function decodeUtf8(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    const len = b < 0x80 ? 1 : b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 0;
    if (len === 0 || i + len > bytes.length) return '�';
    let cp = len === 1 ? b : len === 2 ? b & 0x1f : len === 3 ? b & 0x0f : b & 0x07;
    for (let k = 1; k < len; k++) cp = (cp << 6) | (bytes[i + k] & 0x3f);
    out += String.fromCodePoint(cp);
    i += len;
  }
  return out;
}
