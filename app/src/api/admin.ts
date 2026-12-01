// Admin API: lista korisnika, kreiranje, uloga i onemogućavanje. Zahtjevi idu samo na adresu servera, uz sesiju.
// Greške su AdminApiError sa kodom koji servis vraća; aplikacija ih prevodi u tekst (ne "nema veze" za greške servera).
export type AdminErrorCode =
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'email_taken'
  | 'last_admin'
  | 'rate_limited'
  | 'password'
  | 'invalid'
  | 'not_found'
  | 'server';

export class AdminApiError extends Error {
  constructor(
    public readonly code: AdminErrorCode,
    // Za greške pravila lozinke: tačno pravilo koje nedostaje (npr. auth.password_needs_digit).
    public readonly rule?: string
  ) {
    super(code);
    this.name = 'AdminApiError';
  }
}

export type Language = 'bs' | 'it' | 'en' | 'de';

export interface AdminUser {
  id: number;
  email: string;
  role: 'admin' | 'user';
  full_name: string | null;
  disabled: boolean;
  created_at: number;
  last_login_at: number | null;
  language: Language;
}

const TIMEOUT_MS = 15000;

async function send(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new AdminApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

// Greška iz odgovora servera: kod se prevodi u AdminErrorCode, pravilo lozinke se čuva posebno.
async function failure(res: Response): Promise<AdminApiError> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; field?: string; reason?: string };
  const err = body.error ?? '';
  if (res.status === 401) return new AdminApiError('unauthorized');
  if (res.status === 403) return new AdminApiError('forbidden');
  if (res.status === 404) return new AdminApiError('not_found');
  if (res.status === 429) return new AdminApiError('rate_limited');
  if (err === 'auth.email_taken') return new AdminApiError('email_taken');
  if (err === 'admin.last_admin') return new AdminApiError('last_admin');
  if (err.startsWith('auth.password_')) return new AdminApiError('password', err);
  if (res.status === 400) return new AdminApiError('invalid');
  return new AdminApiError('server');
}

export async function listUsers(serverUrl: string, token: string): Promise<AdminUser[]> {
  const res = await send(`${serverUrl}/admin/users`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (!res.ok) throw await failure(res);
  const body = (await res.json()) as { users: AdminUser[] };
  return body.users;
}

export interface NewUserInput {
  fullName: string;
  email: string;
  password: string;
  role: 'user' | 'admin';
  language: Language;
}

export async function createUser(serverUrl: string, token: string, input: NewUserInput): Promise<AdminUser> {
  const res = await send(`${serverUrl}/admin/users`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: input.email, password: input.password, role: input.role, full_name: input.fullName, language: input.language }),
  });
  if (!res.ok) throw await failure(res);
  return ((await res.json()) as { user: AdminUser }).user;
}

export async function updateUser(serverUrl: string, token: string, id: number, patch: { role?: 'user' | 'admin'; disabled?: boolean }): Promise<AdminUser> {
  const res = await send(`${serverUrl}/admin/users/${id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw await failure(res);
  return ((await res.json()) as { user: AdminUser }).user;
}
