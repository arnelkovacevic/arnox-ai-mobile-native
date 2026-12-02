// Računi: prijava (e-mail i lozinka), provjera sesije i odjava. Zahtjevi idu samo na adresu servera.
// Lozinka se šalje u tijelu zahtjeva (ne u URL-u) i nikad se ne čuva ni ne loguje.
import { normalizeServerUrl } from '@/storage/backend';

export type AuthErrorCode = 'invalid' | 'rate_limited' | 'bad-url' | 'network' | 'timeout' | 'server';

export class AuthApiError extends Error {
  constructor(public readonly code: AuthErrorCode) {
    super(code);
    this.name = 'AuthApiError';
  }
}

export interface SessionUser {
  id: number;
  email: string;
  isAdmin: boolean;
}

export interface LoginOk {
  token: string;
  expiresAt: number;
  user: SessionUser;
}

const TIMEOUT_MS = 10000;

function baseOf(rawUrl: string): string {
  const base = normalizeServerUrl(rawUrl);
  if (!base) throw new AuthApiError('bad-url');
  return base;
}

// Jedan zahtjev sa vremenskim limitom. Mrežne greške i isteci se razlikuju.
async function call(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new AuthApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

export async function login(rawUrl: string, email: string, password: string): Promise<LoginOk> {
  const res = await call(`${baseOf(rawUrl)}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status === 429) throw new AuthApiError('rate_limited');
  if (res.status === 401) throw new AuthApiError('invalid');
  if (!res.ok) throw new AuthApiError('server');
  const body = (await res.json()) as { token?: unknown; expires_at?: unknown; user?: { id?: unknown; email?: unknown; is_admin?: unknown } };
  if (typeof body.token !== 'string' || typeof body.expires_at !== 'number' || typeof body.user?.email !== 'string') {
    throw new AuthApiError('server');
  }
  return {
    token: body.token,
    expiresAt: body.expires_at,
    user: { id: Number(body.user.id), email: body.user.email, isAdmin: body.user.is_admin === true },
  };
}

// Provjera sesije. Vraća korisnika, ili null ako sesija ne važi (401).
export async function me(rawUrl: string, token: string): Promise<SessionUser | null> {
  const res = await call(`${baseOf(rawUrl)}/auth/me`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) return null;
  // Previše zahtjeva nije greška servera: prijava prikazuje poruku o limitu, a sesija ostaje.
  if (res.status === 429) throw new AuthApiError('rate_limited');
  if (!res.ok) throw new AuthApiError('server');
  const body = (await res.json()) as { user?: { id?: unknown; email?: unknown; is_admin?: unknown } };
  if (typeof body.user?.email !== 'string') throw new AuthApiError('server');
  return { id: Number(body.user.id), email: body.user.email, isAdmin: body.user.is_admin === true };
}

// Odjava: opozove sesiju na serveru. Greška mreže se prijavljuje, ali lokalna sesija se svejedno briše.
export async function logout(rawUrl: string, token: string): Promise<void> {
  await call(`${baseOf(rawUrl)}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
}
