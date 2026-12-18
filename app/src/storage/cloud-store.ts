// Cloud provajder na telefonu (OpenRouter, Gemini, Anthropic, OpenAI, DeepSeek, Kimi, Mistral): ključ, izabrani modeli, imena modela i uključenost veze. Sve je vezano za
// PRIJAVLJENI NALOG (drugi nalog na istom telefonu ima svoje). Ključ je tajna: samo u sigurnom spremištu
// (expo-secure-store na telefonu; localStorage samo za web razvoj, isto kao token sesije).
// Ključ nikad ne ide u logove, u server, ni u zahtjev osim onih ka samom provajderu (openrouter.ai, Google, Anthropic, OpenAI, DeepSeek, Moonshot, Mistral).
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

export interface CloudStore {
  saveKey(raw: string): Promise<void>;
  // Vraća sačuvani ključ ovog naloga ili null.
  loadKey(): Promise<string | null>;
  deleteKey(): Promise<void>;
  // Izabrani modeli (ID-jevi kod provajdera, bez prefiksa aplikacije).
  loadModels(): Promise<string[]>;
  saveModels(ids: string[]): Promise<void>;
  // Imena modela (id -> ime), da lista radi i kad server nije dostupan.
  loadNames(): Promise<Record<string, string>>;
  saveNames(names: Record<string, string>): Promise<void>;
  // Koji modeli primaju slike (id -> da/ne). Model bez zapisa: provajder to ne kaže.
  loadVision(): Promise<Record<string, boolean>>;
  saveVision(vision: Record<string, boolean>): Promise<void>;
  // Uključenost veze (prekidač u listi). Zadano: uključeno.
  loadEnabled(): Promise<boolean>;
  saveEnabled(on: boolean): Promise<void>;
  // Uklanjanje veze: briše ključ, izbor modela, imena i prekidač ovog naloga.
  clear(): Promise<void>;
}

export function createCloudStore(provider: 'openrouter' | 'gemini' | 'anthropic' | 'openai' | 'deepseek' | 'kimi' | 'mistral'): CloudStore {
  // Ime stavke u spremištu za prijavljeni nalog, ili null bez naloga.
  const nameOf = async (kind: string) => {
    const scope = await scopeOrNull();
    return scope ? keyFor(`arnoxai_mob_${provider}_${kind}`, scope) : null;
  };
  const read = async (kind: string) => {
    const name = await nameOf(kind);
    return name ? readRaw(name) : null;
  };
  const write = async (kind: string, value: string) => {
    const name = await nameOf(kind);
    if (name) await writeRaw(name, value);
  };
  const parse = (raw: string | null): unknown => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  };

  return {
    saveKey: (raw) => write('key', raw.trim()),
    loadKey: () => read('key'),
    async deleteKey() {
      const name = await nameOf('key');
      if (name) await removeRaw(name);
    },
    async loadModels() {
      const v = parse(await read('models'));
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    },
    saveModels: (ids) => write('models', JSON.stringify(ids)),
    async loadNames() {
      const v = parse(await read('names'));
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return {};
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === 'string')) as Record<string, string>;
    },
    saveNames: (names) => write('names', JSON.stringify(names)),
    async loadVision() {
      const v = parse(await read('vision'));
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return {};
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === 'boolean')) as Record<string, boolean>;
    },
    saveVision: (vision) => write('vision', JSON.stringify(vision)),
    loadEnabled: async () => (await read('enabled')) !== 'false',
    saveEnabled: (on) => write('enabled', on ? 'true' : 'false'),
    async clear() {
      for (const kind of ['key', 'models', 'names', 'vision', 'enabled']) {
        const name = await nameOf(kind);
        if (name) await removeRaw(name);
      }
    },
  };
}
