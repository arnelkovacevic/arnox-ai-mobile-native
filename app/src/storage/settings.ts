// Postavke aplikacije (adresa servera, naziv modela). Nisu tajne; čuvaju se u tabeli `settings`
// u SQLite-u (expo-sqlite je u Expo Go-u i radi na webu; MMKV nije u Expo Go-u).
// Token NIJE ovdje (vidi token.ts).
//
// Čitanje je sinhrono iz memorijskog keša koji se učita pri otvaranju baze (loadSettings).
// Upis ažurira keš odmah i perzistira u bazu u pozadini (flushSettings čeka upise).
import { normalizeHex } from '@/theme/bubbles';
import { normalizeServerUrl } from './backend';

const KEY_SERVER_URL = 'server.url';
const KEY_MODEL = 'chat.model';
const KEY_APPEARANCE = 'appearance';

export type AppearanceMode = 'system' | 'light' | 'dark';

const KEY_LANGUAGE = 'language';
const KEY_NICKNAME = 'nickname';
const SUPPORTED_LANGUAGES = ['bs', 'en', 'it', 'de'] as const;
type StoredLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export function getLanguage(): StoredLanguage {
  const raw = cache.get(KEY_LANGUAGE);
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(raw ?? '') ? (raw as StoredLanguage) : 'bs';
}

export function setLanguage(lang: StoredLanguage): void {
  cache.set(KEY_LANGUAGE, lang);
  persist(KEY_LANGUAGE, lang);
}

// Prekidači (boolean) čuvaju se kao "1" / "0". Podrazumijevano je uključeno ako nije sačuvano.
export function getFlag(key: string, fallback: boolean): boolean {
  const raw = cache.get(`flag.${key}`);
  if (raw === undefined) return fallback;
  return raw === '1';
}

export function setFlag(key: string, value: boolean): void {
  cache.set(`flag.${key}`, value ? '1' : '0');
  persist(`flag.${key}`, value ? '1' : '0');
}

export function getNickname(): string {
  return cache.get(KEY_NICKNAME) ?? '';
}

export function setNickname(name: string): void {
  const clean = name.trim();
  if (!clean) {
    cache.delete(KEY_NICKNAME);
    persist(KEY_NICKNAME, null);
    return;
  }
  cache.set(KEY_NICKNAME, clean);
  persist(KEY_NICKNAME, clean);
}
const DEFAULT_MODEL = 'qwen3.5:4b';

export interface SettingsDb {
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]>;
}

let database: SettingsDb | null = null;
const cache = new Map<string, string>();
let pending: Promise<unknown>[] = [];

// Učitava sve postavke iz baze u keš. Poziva se jednom pri otvaranju baze.
export async function loadSettings(db: SettingsDb): Promise<void> {
  database = db;
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  cache.clear();
  for (const row of rows) cache.set(row.key, row.value);
}

function persist(key: string, value: string | null): void {
  if (!database) return;
  const op =
    value === null
      ? database.runAsync('DELETE FROM settings WHERE key = ?', key)
      : database.runAsync(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          key,
          value
        );
  pending.push(op);
}

// Čeka da svi upisi u toku budu gotovi (koristi se u testovima i prije zatvaranja).
export async function flushSettings(): Promise<void> {
  const current = pending;
  pending = [];
  await Promise.all(current);
}

export function getServerUrl(): string | null {
  return cache.get(KEY_SERVER_URL) ?? null;
}

// Vraća false ako adresa nije ispravna (i ne sprema je).
export function setServerUrl(raw: string): boolean {
  const normalized = normalizeServerUrl(raw);
  if (!normalized) return false;
  cache.set(KEY_SERVER_URL, normalized);
  persist(KEY_SERVER_URL, normalized);
  return true;
}

// Briše adresu servera (aplikacija tada ne šalje nijedan zahtjev).
export function clearServerUrl(): void {
  cache.delete(KEY_SERVER_URL);
  persist(KEY_SERVER_URL, null);
}

export function getAppearance(): AppearanceMode {
  const raw = cache.get(KEY_APPEARANCE);
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

export function setAppearance(mode: AppearanceMode): void {
  cache.set(KEY_APPEARANCE, mode);
  persist(KEY_APPEARANCE, mode);
}

export function getModel(): string {
  return cache.get(KEY_MODEL) ?? DEFAULT_MODEL;
}

export function setModel(name: string): void {
  const clean = name.trim();
  if (!clean) return;
  cache.set(KEY_MODEL, clean);
  persist(KEY_MODEL, clean);
}

// Profil: puno ime i putanja do lokalne fotografije (sve se čuva samo na uređaju).
export function getFullName(): string {
  return cache.get('profile.fullName') ?? '';
}

export function setFullName(name: string): void {
  const clean = name.trim().slice(0, 80);
  if (!clean) {
    cache.delete('profile.fullName');
    persist('profile.fullName', null);
    return;
  }
  cache.set('profile.fullName', clean);
  persist('profile.fullName', clean);
}

export function getProfilePhoto(): string | null {
  return cache.get('profile.photo') ?? null;
}

export function setProfilePhoto(path: string | null): void {
  if (!path) {
    cache.delete('profile.photo');
    persist('profile.photo', null);
    return;
  }
  cache.set('profile.photo', path);
  persist('profile.photo', path);
}

// Izbor boje poruka korisnika: null = zadana siva, 'accent' = prati naglasak, inače #RRGGBB.
export function getBubble(): string | null {
  const raw = cache.get('appearance.bubble');
  if (raw === 'accent') return 'accent';
  return normalizeHex(raw ?? '');
}

export function setBubble(choice: string | null): void {
  if (!choice) {
    cache.delete('appearance.bubble');
    persist('appearance.bubble', null);
    return;
  }
  cache.set('appearance.bubble', choice);
  persist('appearance.bubble', choice);
}

// Boja naglaska (jedan od pet izbora iz src/theme/accents.ts).
export function getAccentId(): 'blue' | 'purple' | 'red' | 'green' | 'orange' {
  const raw = cache.get('appearance.accent');
  // Zadani naglasak je Viola (purple), dok korisnik ne izabere drugi.
  return raw === 'blue' || raw === 'red' || raw === 'green' || raw === 'orange' ? raw : 'purple';
}

export function setAccentId(id: 'blue' | 'purple' | 'red' | 'green' | 'orange'): void {
  cache.set('appearance.accent', id);
  persist('appearance.accent', id);
}

