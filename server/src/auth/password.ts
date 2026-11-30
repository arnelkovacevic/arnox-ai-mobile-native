// Lozinke: scrypt (ugrađen u Node) sa nasumičnom solju. Parametri su u samom hashu, pa se kasnije mogu
// promijeniti bez gubljenja postojećih računa. Pravila važe samo pri kreiranju računa.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;

// N=2^17, r=8, p=1 (cilj oko 300 ms na ovom Macu; mjereno u izvještaju).
export const SCRYPT_PARAMS = { N: 131072, r: 8, p: 1 } as const;
const KEYLEN = 64;
const SALT_BYTES = 16;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEYLEN, { ...SCRYPT_PARAMS, maxmem: 256 * 1024 * 1024 });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// Provjera lozinke protiv sačuvanog hasha. Neispravan format daje false.
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) || expected.length === 0) return false;
  const key = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 256 * 1024 * 1024 });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Pravila za lozinku (pri kreiranju računa). Vraća kod greške ili null ako je lozinka dobra.
export function validatePassword(password: string): string | null {
  if (password.length < 10) return 'auth.password_too_short';
  if (!/[a-z]/.test(password)) return 'auth.password_needs_lower';
  if (!/[A-Z]/.test(password)) return 'auth.password_needs_upper';
  if (!/[0-9]/.test(password)) return 'auth.password_needs_digit';
  if (!/[^A-Za-z0-9]/.test(password)) return 'auth.password_needs_special';
  if (new Set(password).size === 1) return 'auth.password_repeated';
  return null;
}
