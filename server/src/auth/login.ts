// Prijava: provjera lozinke, opšta poruka za pogrešne podatke, i ograničenje pokušaja
// (5 po e-mailu i 20 po IP adresi u 10 minuta). Uspjeh ne briše pokušaje. Nikad ne logira lozinku ni e-mail.
import type { AccountStore } from './store.js';
import { hashPassword, verifyPassword } from './password.js';
import { issueSession } from './session.js';

export const LOGIN_WINDOW_MS = 10 * 60 * 1000;
export const LOGIN_MAX_PER_EMAIL = 5;
export const LOGIN_MAX_PER_IP = 20;

export type LoginResult =
  | { kind: 'ok'; token: string; expiresAt: number; user: { id: number; email: string; isAdmin: boolean } }
  | { kind: 'invalid' }
  | { kind: 'disabled' }
  | { kind: 'rate_limited' };

// Lažni hash za nepoznate e-mailove: isti posao (scrypt) kao za postojeće račune, pa vrijeme ne otkriva račun.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword('dummy-password-for-timing-1A');
  return dummyHash;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export async function login(store: AccountStore, rawEmail: string, password: string, ip: string, now: number = Date.now()): Promise<LoginResult> {
  const email = normalizeEmail(rawEmail);
  const since = now - LOGIN_WINDOW_MS;
  if (store.countAttemptsByEmail(email, since) >= LOGIN_MAX_PER_EMAIL || store.countAttemptsByIp(ip, since) >= LOGIN_MAX_PER_IP) {
    return { kind: 'rate_limited' };
  }
  const user = store.findUserByEmail(email);
  // Lozinka se uvijek provjerava (isto vrijeme za nepostojeći e-mail), da odgovor ne otkrije račun.
  const hash = user ? user.password_hash : await getDummyHash();
  const ok = await verifyPassword(password, hash);
  if (!user || !ok) {
    store.recordAttempt(email, ip, false, now);
    return { kind: 'invalid' };
  }
  // Lozinka je tačna, ali je račun onemogućen: nema sesije. Tek ovdje se javlja da račun postoji.
  if (user.disabled === 1) return { kind: 'disabled' };
  store.recordAttempt(email, ip, true, now);
  store.setLastLogin(user.id, now);
  const session = issueSession(store, user.id, now);
  return { kind: 'ok', token: session.token, expiresAt: session.expiresAt, user: { id: user.id, email: user.email, isAdmin: user.is_admin === 1 } };
}
