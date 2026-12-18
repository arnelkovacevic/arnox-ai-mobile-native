// Cloud slike se čuvaju samo na telefonu, po nalogu: fajl po slici i index.json s opisom i modelom.
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { loadAccount } from '@/storage/account';

export interface PhoneImage {
  id: number;
  file: string;
  model: string;
  prompt: string;
  createdAt: number;
  uri: string;
}

type Entry = Omit<PhoneImage, 'uri'>;

async function folder(): Promise<string | null> {
  const account = await loadAccount().catch(() => null);
  return account ? `${LegacyFileSystem.documentDirectory ?? ''}generated/${account.id}/` : null;
}

async function readIndex(dir: string): Promise<Entry[]> {
  const raw = await LegacyFileSystem.readAsStringAsync(`${dir}index.json`).catch(() => '[]');
  try {
    const list = JSON.parse(raw) as Entry[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const writeIndex = (dir: string, list: Entry[]) => LegacyFileSystem.writeAsStringAsync(`${dir}index.json`, JSON.stringify(list));

// Izmjene indeksa idu jedna za drugom, da se istovremeni upisi ne pregaze.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job);
  queue = next.catch(() => undefined);
  return next;
}

export async function listPhoneImages(): Promise<PhoneImage[]> {
  const dir = await folder();
  return dir ? (await readIndex(dir)).map((e) => ({ ...e, uri: `${dir}${e.file}` })) : [];
}

export function addPhoneImage(base64: string, model: string, prompt: string): Promise<PhoneImage> {
  return inOrder(async () => {
    const dir = await folder();
    if (!dir) throw new Error('no_account');
    await LegacyFileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const id = Date.now();
    const file = `${id}.${base64.startsWith('iVBOR') ? 'png' : 'jpg'}`;
    await LegacyFileSystem.writeAsStringAsync(`${dir}${file}`, base64, { encoding: LegacyFileSystem.EncodingType.Base64 });
    const entry: Entry = { id, file, model, prompt, createdAt: id };
    await writeIndex(dir, [entry, ...(await readIndex(dir))]);
    return { ...entry, uri: `${dir}${file}` };
  });
}

export function deletePhoneImage(id: number): Promise<void> {
  return inOrder(async () => {
    const dir = await folder();
    if (!dir) return;
    const list = await readIndex(dir);
    const entry = list.find((e) => e.id === id);
    if (!entry) return;
    await LegacyFileSystem.deleteAsync(`${dir}${entry.file}`, { idempotent: true });
    await writeIndex(dir, list.filter((e) => e.id !== id));
  });
}
