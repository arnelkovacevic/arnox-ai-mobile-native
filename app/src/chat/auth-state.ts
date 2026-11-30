// Čista logika za prijavu (testira se u Jestu): provjera unosa i mapiranje grešaka na prijevod.
import type { AuthErrorCode } from '@/api/auth';

export type LoginInputCheck = { ok: true } | { ok: false; reason: 'empty' | 'email' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkLoginInput(email: string, password: string): LoginInputCheck {
  if (email.trim().length === 0 || password.length === 0) return { ok: false, reason: 'empty' };
  if (email.trim().length > 254 || !EMAIL_RE.test(email.trim())) return { ok: false, reason: 'email' };
  return { ok: true };
}

export type AuthMessageKey =
  | 'loginInvalid'
  | 'loginRateLimited'
  | 'loginNoServer'
  | 'testUnreachable'
  | 'testTimeout'
  | 'errorGeneric';

// Greška prijave -> ključ prijevoda. Pogrešna lozinka i nepostojeći e-mail imaju istu poruku.
export function authErrorKey(code: AuthErrorCode): AuthMessageKey {
  switch (code) {
    case 'invalid':
      return 'loginInvalid';
    case 'rate_limited':
      return 'loginRateLimited';
    case 'bad-url':
      return 'loginNoServer';
    case 'network':
      return 'testUnreachable';
    case 'timeout':
      return 'testTimeout';
    default:
      return 'errorGeneric';
  }
}
