// ARX kod (Crockford base32 + sha256): isti referentni kodovi kao na serveru, round-trip, greške i sha256 vektori.
import { decodePairingCode, checksumOf } from '@/startup/pairing-code';
import { sha256Bytes } from '@/startup/sha256';

const URL_ = 'http://203.0.113.10:8787';
// Isti vektori kao u server/src/pairing-code.test.ts (provjereni u Pythonu).
const VECTOR = 'ARX-D1T7-8W1T-5WQK-4C1K-5RR2-WC9H-6CQ3-2C1T-70VK-GDR-46V3';
const VECTOR_HTTPS = 'ARX-D1T7-8W3K-78QJ-YRBJ-DSQQ-GBK5-F1GP-TW3C-CMQ6-6VVD-AK1G';

const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');

describe('sha256', () => {
  it('poznati vektori (prazan ulaz, "abc", 1000 znakova i UTF-8 "ž")', () => {
    expect(hex(sha256Bytes(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex(sha256Bytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hex(sha256Bytes('a'.repeat(1000)))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
    expect(hex(sha256Bytes('ž'))).toBe('4b6877a9d48058e5c23046bd3cd92f4c7604f0c1f8509d42b9112e057023b872');
  });
});

describe('ARX kod: referentni i round-trip', () => {
  it('referentni kod dekodira u tačnu adresu', () => {
    expect(decodePairingCode(VECTOR)).toEqual({ ok: true, url: URL_ });
    expect(decodePairingCode(VECTOR_HTTPS)).toEqual({ ok: true, url: 'https://arnox.example.com' });
  });

  it('kontrolna suma je prva 4 znaka base32 od sha256 tijela', () => {
    expect(checksumOf('D1T78W1T5WQK4C1K5RR2WC9H6CQ32C1T70VKGDR')).toBe('46V3');
  });
});

describe('ARX kod: neosjetljivost i greške', () => {
  it('mala slova, crtice i razmaci se ignorišu', () => {
    expect(decodePairingCode(VECTOR.toLowerCase())).toEqual({ ok: true, url: URL_ });
    expect(decodePairingCode('  arx d1t7 8w1t 5wqk 4c1k 5rr2 wc9h 6cq3 2c1t 70vk gdr 46v3 ')).toEqual({ ok: true, url: URL_ });
  });

  it('greška u jednom znaku pada na kontrolnoj sumi', () => {
    expect(decodePairingCode(VECTOR.replace('D1T7', 'D2T7'))).toEqual({ ok: false, reason: 'checksum' });
    expect(decodePairingCode(VECTOR.replace('46V3', '46V4'))).toEqual({ ok: false, reason: 'checksum' });
  });

  it('prazan tekst, drugi QR (https adresa bez ARX prefiksa) i prekratak kod se odbijaju bez pada', () => {
    expect(decodePairingCode('')).toEqual({ ok: false, reason: 'empty' });
    expect(decodePairingCode('https://example.com')).toEqual({ ok: false, reason: 'prefix' });
    expect(decodePairingCode('ARX-AB')).toEqual({ ok: false, reason: 'checksum' });
  });

  it('znak van abecede se odbija', () => {
    expect(decodePairingCode('ARX-U1T7-8W1T-5WQK-4C1K-5RR2-WC9H-6CQ3-2C1T-70VK-GDR-46V3')).toEqual({ ok: false, reason: 'alphabet' });
  });
});
