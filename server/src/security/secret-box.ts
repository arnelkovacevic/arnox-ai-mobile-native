// Šifrovanje tajni u bazi (npr. Gmail refresh token): AES-256-GCM, ključ iz CREDENTIALS_MASTER_KEY.
// Format šifrata: base64(iv || tag || ciphertext). Ništa se ne logira i ključ se nikad ne vraća.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Registar kodova grešaka za ovaj modul (isti obrazac kao WEB_ERROR_CODES).
export const CREDENTIAL_ERROR_CODES = ['credentials_key_missing', 'credentials_key_invalid', 'credentials_decrypt_failed'] as const;
export type CredentialErrorCode = (typeof CREDENTIAL_ERROR_CODES)[number];

export class CredentialError extends Error {
  constructor(public readonly code: CredentialErrorCode) {
    super(code);
    this.name = 'CredentialError';
  }
}

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

// Čita ključ iz okruženja. Nedostaje ili je nevažeći (base64, tačno 32 bajta): greška sa kodom.
function masterKey(): Buffer {
  const raw = (process.env.CREDENTIALS_MASTER_KEY ?? '').trim();
  if (raw === '') throw new CredentialError('credentials_key_missing');
  if (!BASE64_RE.test(raw)) throw new CredentialError('credentials_key_invalid');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== KEY_BYTES || key.toString('base64') !== raw) throw new CredentialError('credentials_key_invalid');
  return key;
}

// Da li je ključ ispravno postavljen (bez vraćanja ključa i bez greške).
export function hasMasterKey(): boolean {
  try {
    masterKey();
    return true;
  } catch {
    return false;
  }
}

// Šifruje tekst. Svaki poziv ima novi IV, pa isti tekst daje različit šifrat.
export function encryptSecret(plaintext: string): string {
  const key = masterKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, body]).toString('base64');
}

// Dešifruje šifrat. Pogrešan ključ ili izmijenjen šifrat daju kod credentials_decrypt_failed.
export function decryptSecret(ciphertext: string): string {
  const key = masterKey();
  const buf = Buffer.from(ciphertext, 'base64');
  if (buf.length <= IV_BYTES + TAG_BYTES) throw new CredentialError('credentials_decrypt_failed');
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const body = buf.subarray(IV_BYTES + TAG_BYTES);
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
  } catch {
    throw new CredentialError('credentials_decrypt_failed');
  }
}
