// OpenRouter na telefonu: ključ, izabrani modeli, imena modela i uključenost veze. Sve je vezano za
// PRIJAVLJENI NALOG (drugi nalog na istom telefonu ima svoje). Ključ je tajna: samo u sigurnom spremištu
// (expo-secure-store na telefonu; localStorage samo za web razvoj, isto kao token sesije).
// Ključ nikad ne ide u logove, u server, ni u zahtjev osim onih ka openrouter.ai.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { loadAccount } from './account';
import { chooseTokenBackend } from './backend';

const backend = chooseTokenBackend(Platform.OS);

// Ključ za spremanje po nalogu. Bez prijavljenog naloga nema ničega (vraća null).
async function scopeOrNull(): Promise<string | null> {
  const account = await loadAccount().catch(() => null);
  return account ? String(account.id) : null;
}

async function readRaw(name: string): Promise<string | null> {
  return backend === 'secure-store' ? SecureStore.getItemAsync(name) : window.localStorage.getItem(name);
}

async function writeRaw(name: string, value: string): Promise<void> {
  if (backend === 'secure-store') await SecureStore.setItemAsync(name, value);
  else window.localStorage.setItem(name, value);
}

async function removeRaw(name: string): Promise<void> {
  if (backend === 'secure-store') await SecureStore.deleteItemAsync(name);
  else window.localStorage.removeItem(name);
}

function keyFor(base: string, scope: string): string {
  return `${base}.${scope}`;
}

// --- ključ ---

export async function saveOpenRouterKey(raw: string): Promise<void> {
  const scope = await scopeOrNull();
  if (!scope) return;
  await writeRaw(keyFor('arnoxai_mob_openrouter_key', scope), raw.trim());
}

// Vraća sačuvani ključ ovog naloga ili null.
export async function loadOpenRouterKey(): Promise<string | null> {
  const scope = await scopeOrNull();
  if (!scope) return null;
  return readRaw(keyFor('arnoxai_mob_openrouter_key', scope));
}

export async function deleteOpenRouterKey(): Promise<void> {
  const scope = await scopeOrNull();
  if (!scope) return;
  await removeRaw(keyFor('arnoxai_mob_openrouter_key', scope));
}

// --- izabrani modeli (ID-jevi, npr. "nvidia/nemotron-3-ultra-550b-a55b:free") ---

export async function loadSelectedModels(): Promise<string[]> {
  const scope = await scopeOrNull();
  if (!scope) return [];
  const raw = await readRaw(keyFor('arnoxai_mob_openrouter_models', scope));
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveSelectedModels(ids: string[]): Promise<void> {
  const scope = await scopeOrNull();
  if (!scope) return;
  await writeRaw(keyFor('arnoxai_mob_openrouter_models', scope), JSON.stringify(ids));
}

// --- imena modela sa OpenRoutera (id -> ime), da lista radi i kad server nije dostupan ---

export async function loadModelNames(): Promise<Record<string, string>> {
  const scope = await scopeOrNull();
  if (!scope) return {};
  const raw = await readRaw(keyFor('arnoxai_mob_openrouter_names', scope));
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === 'string')) as Record<string, string>;
  } catch {
    return {};
  }
}

export async function saveModelNames(names: Record<string, string>): Promise<void> {
  const scope = await scopeOrNull();
  if (!scope) return;
  await writeRaw(keyFor('arnoxai_mob_openrouter_names', scope), JSON.stringify(names));
}

// --- uključenost veze (prekidač u listi). Zadano: uključeno ---

export async function loadOpenRouterEnabled(): Promise<boolean> {
  const scope = await scopeOrNull();
  if (!scope) return true;
  const raw = await readRaw(keyFor('arnoxai_mob_openrouter_enabled', scope));
  return raw !== 'false';
}

export async function saveOpenRouterEnabled(on: boolean): Promise<void> {
  const scope = await scopeOrNull();
  if (!scope) return;
  await writeRaw(keyFor('arnoxai_mob_openrouter_enabled', scope), on ? 'true' : 'false');
}
