// Sesije: token je nasumičan (32 bajta, base64url), u bazi se čuva samo SHA-256 hash.
// Poređenje hasha ide kroz timingSafeEqual. Trajanje je 90 dana od zadnjeg korištenja (klizno).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AccountStore, UserRow } from './store.js';

export const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export interface IssuedSession {
  token: string;
  expiresAt: number;
}

export function issueSession(store: AccountStore, userId: number, now: number = Date.now()): IssuedSession {
  const token = newToken();
  const expiresAt = now + SESSION_DAYS * DAY_MS;
  store.createSession(userId, hashToken(token), now, expiresAt);
  return { token, expiresAt };
}

export interface ResolvedUser {
  id: number;
  email: string;
  isAdmin: boolean;
  sessionId: number;
  expiresAt: number;
}

// Vraća korisnika za važeću sesiju ili null (nepoznat, opozvan, istekao token).
export function resolveSession(store: AccountStore, token: string, now: number = Date.now()): ResolvedUser | null {
  if (token.length === 0 || token.length > 200) return null;
  const hash = hashToken(token);
  const session = store.findSessionByTokenHash(hash);
  if (!session) return null;
  const a = Buffer.from(session.token_hash, 'utf8');
  const b = Buffer.from(hash, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (session.revoked_at !== null || session.expires_at <= now) return null;
  const user: UserRow | undefined = store.findUserById(session.user_id);
  // Onemogućen korisnik nema pristup ni sa postojećom sesijom.
  if (!user || user.disabled === 1) return null;
  const expiresAt = now + SESSION_DAYS * DAY_MS;
  store.touchSession(session.id, now, expiresAt);
  return { id: user.id, email: user.email, isAdmin: user.is_admin === 1, sessionId: session.id, expiresAt };
}

// Ekstrakcija tokena iz zaglavlja Authorization: Bearer <token>.
export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}
