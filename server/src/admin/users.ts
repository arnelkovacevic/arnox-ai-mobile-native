// Admin upravljanje računima: kreiranje, uloga, onemogućavanje. Čista logika nad AccountStore-om
// (HTTP rute su u app.ts). Lozinke i e-mailovi se ne logiraju; logiraju se samo ID-jevi.
import type { AccountStore, UserRow } from '../auth/store.js';
import { hashPassword, validatePassword } from '../auth/password.js';
import { normalizeField, NAME_MAX_CHARS } from '../auth/profile.js';

export const ADMIN_CREATE_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Javni oblik korisnika (bez hash-a lozinke i bez ostalih unutrašnjih polja).
export interface PublicUser {
  id: number;
  email: string;
  role: 'admin' | 'user';
  full_name: string | null;
  disabled: boolean;
  created_at: number;
  last_login_at: number | null;
  language: string;
}

// Jezici u kojima aplikacija radi (isti skup kao u profilu).
export const LANGUAGES = ['bs', 'it', 'en', 'de'] as const;
export type Language = (typeof LANGUAGES)[number];

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

export function toPublic(u: {
  id: number;
  email: string;
  is_admin: number;
  full_name: string | null;
  disabled: number;
  created_at: number;
  last_login_at: number | null;
  language: string;
}): PublicUser {
  return {
    id: u.id,
    email: u.email,
    role: u.is_admin === 1 ? 'admin' : 'user',
    full_name: u.full_name,
    disabled: u.disabled === 1,
    created_at: u.created_at,
    last_login_at: u.last_login_at,
    language: u.language,
  };
}

// Ograničenje: najviše ADMIN_CREATE_PER_HOUR kreiranja po administratoru u satu.
export function createAdminLimiter(): (adminId: number, now: number) => boolean {
  const hits = new Map<number, number[]>();
  return (adminId, now) => {
    const recent = (hits.get(adminId) ?? []).filter((t) => now - t < HOUR_MS);
    if (recent.length >= ADMIN_CREATE_PER_HOUR) {
      hits.set(adminId, recent);
      return false;
    }
    recent.push(now);
    hits.set(adminId, recent);
    return true;
  };
}

export type CreateResult =
  | { kind: 'created'; user: PublicUser }
  | { kind: 'invalid'; field: string; reason: string }
  | { kind: 'email_taken' }
  | { kind: 'rate_limited' };

export interface CreateInput {
  email: unknown;
  password: unknown;
  role: unknown;
  full_name: unknown;
  language?: unknown;
}

export async function createUserByAdmin(
  store: AccountStore,
  allowCreate: (adminId: number, now: number) => boolean,
  adminId: number,
  input: CreateInput,
  log: (line: string) => void,
  now: number = Date.now()
): Promise<CreateResult> {
  if (typeof input.email !== 'string' || input.email.length > 254) return { kind: 'invalid', field: 'email', reason: 'format' };
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { kind: 'invalid', field: 'email', reason: 'format' };
  if (typeof input.password !== 'string') return { kind: 'invalid', field: 'password', reason: 'auth.password_too_short' };
  const rule = validatePassword(input.password);
  if (rule) return { kind: 'invalid', field: 'password', reason: rule };
  if (input.role !== 'user' && input.role !== 'admin') return { kind: 'invalid', field: 'role', reason: 'role' };
  // Ime je opciono: ako nije poslato, ostaje prazno.
  const name = input.full_name === undefined ? { ok: true as const, value: null } : normalizeField(input.full_name, NAME_MAX_CHARS);
  if (!name.ok) return { kind: 'invalid', field: 'full_name', reason: name.reason };
  // Jezik je opcion (zadano bs), ali ako je poslat mora biti podržan.
  const language = input.language === undefined ? 'bs' : input.language;
  if (!isLanguage(language)) return { kind: 'invalid', field: 'language', reason: 'language' };
  if (!allowCreate(adminId, now)) return { kind: 'rate_limited' };
  if (store.findUserByEmail(email)) return { kind: 'email_taken' };
  const hash = await hashPassword(input.password);
  const id = store.createUser(email, hash, input.role === 'admin', now);
  store.updateProfile(id, { fullName: name.value });
  // Kreiranje ne znači ručni izbor korisnika: jezik telefona ostaje važeći dok korisnik ne promijeni jezik.
  store.setLanguage(id, language, false);
  log(`ADMIN user_created admin=${adminId} user=${id}`);
  const row = store.findUserById(id);
  if (!row) return { kind: 'invalid', field: 'email', reason: 'format' };
  return { kind: 'created', user: toPublic(row) };
}

export interface UpdateInput {
  role?: unknown;
  disabled?: unknown;
}

export type UpdateResult =
  | { kind: 'ok'; user: PublicUser }
  | { kind: 'invalid'; field: string; reason: string }
  | { kind: 'not_found' }
  | { kind: 'last_admin' };

// Izmjena uloge i onemogućavanje. Sve provjere i izmjene su u jednoj transakciji.
export function updateUserByAdmin(
  store: AccountStore,
  adminId: number,
  targetId: number,
  input: UpdateInput,
  log: (line: string) => void,
  now: number = Date.now()
): UpdateResult {
  if (input.role !== undefined && input.role !== 'user' && input.role !== 'admin') return { kind: 'invalid', field: 'role', reason: 'role' };
  if (input.disabled !== undefined && typeof input.disabled !== 'boolean') return { kind: 'invalid', field: 'disabled', reason: 'boolean' };
  if (input.role === undefined && input.disabled === undefined) return { kind: 'invalid', field: 'role', reason: 'empty' };

  return store.transaction<UpdateResult>(() => {
    const target: UserRow | undefined = store.findUserById(targetId);
    if (!target) return { kind: 'not_found' };
    const self = target.id === adminId;
    const wasAdmin = target.is_admin === 1;
    const wasDisabled = target.disabled === 1;
    const newAdmin = input.role !== undefined ? input.role === 'admin' : wasAdmin;
    const newDisabled = input.disabled !== undefined ? (input.disabled as boolean) : wasDisabled;

    // Admin ne može sebi da skine ulogu ili da se onemogući.
    if (self && (!newAdmin || newDisabled)) return { kind: 'last_admin' };
    // Uvijek mora ostati bar jedan aktivan admin.
    const losesActiveAdmin = wasAdmin && !wasDisabled && (!newAdmin || newDisabled);
    if (losesActiveAdmin && store.countActiveAdmins() <= 1) return { kind: 'last_admin' };

    if (newAdmin !== wasAdmin) {
      store.setAdmin(targetId, newAdmin);
      log(`ADMIN role_changed admin=${adminId} user=${targetId}`);
    }
    if (newDisabled !== wasDisabled) {
      store.setDisabled(targetId, newDisabled);
      if (newDisabled) {
        // Sesije se opozivaju u istoj transakciji: onemogućen korisnik odmah gubi pristup.
        store.revokeAllSessions(targetId, now);
        log(`ADMIN user_disabled admin=${adminId} user=${targetId}`);
      } else {
        // Ponovno omogućavanje ne vraća sesije: korisnik se mora ponovo prijaviti.
        log(`ADMIN user_enabled admin=${adminId} user=${targetId}`);
      }
    }
    const row = store.findUserById(targetId);
    if (!row) return { kind: 'not_found' };
    return { kind: 'ok', user: toPublic(row) };
  });
}
