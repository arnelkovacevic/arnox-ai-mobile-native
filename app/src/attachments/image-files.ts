// Lokalna kopija slika priloga: fajl u privatnom folderu aplikacije (ne localStorage, koji postoji samo u browseru).
// Ime fajla je ID priloga na serveru, pa dvije slike nikad ne mogu imati isto ime.
import * as LegacyFileSystem from 'expo-file-system/legacy';

const DIR_NAME = 'attachments';

function dir(): string {
  return `${LegacyFileSystem.documentDirectory ?? ''}${DIR_NAME}/`;
}

// Putanja lokalne kopije za prilog sa servera.
export function localImagePath(serverId: number): string {
  return `${dir()}${serverId}.jpg`;
}

// Zapisuje sliku (base64) kao lokalnu kopiju.
export async function saveLocalImage(serverId: number, base64: string): Promise<string> {
  await LegacyFileSystem.makeDirectoryAsync(dir(), { intermediates: true });
  const path = localImagePath(serverId);
  await LegacyFileSystem.writeAsStringAsync(path, base64, { encoding: LegacyFileSystem.EncodingType.Base64 });
  return path;
}

// Vraća lokalnu kopiju; ako je nema, preuzima je sa servera (samo vlasnik). Neuspjeh baca grešku.
export async function ensureLocalImage(serverUrl: string, token: string, serverId: number): Promise<string> {
  const path = localImagePath(serverId);
  const info = await LegacyFileSystem.getInfoAsync(path);
  if (info.exists) return path;
  await LegacyFileSystem.makeDirectoryAsync(dir(), { intermediates: true });
  const res = await LegacyFileSystem.downloadAsync(`${serverUrl}/attachments/${serverId}/image`, path, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status !== 200) {
    await LegacyFileSystem.deleteAsync(path, { idempotent: true });
    throw new Error('image_download_failed');
  }
  return path;
}

// Sadržaj slike kao base64, za slanje direktno cloud provajderu.
export async function loadImageBase64(serverUrl: string, token: string, serverId: number): Promise<string> {
  const path = await ensureLocalImage(serverUrl, token, serverId);
  return LegacyFileSystem.readAsStringAsync(path, { encoding: LegacyFileSystem.EncodingType.Base64 });
}

// Brisanje lokalne kopije (ako postoji).
export async function deleteLocalImage(serverId: number): Promise<void> {
  await LegacyFileSystem.deleteAsync(localImagePath(serverId), { idempotent: true });
}

// Lokalne kopije slika na telefonu: broj fajlova i ukupno bajtova (za ekran Arhiviranje).
export async function localImagesUsage(): Promise<{ count: number; bytes: number }> {
  const folder = dir();
  const info = await LegacyFileSystem.getInfoAsync(folder).catch(() => null);
  if (!info || !info.exists) return { count: 0, bytes: 0 };
  const names = await LegacyFileSystem.readDirectoryAsync(folder).catch(() => [] as string[]);
  let bytes = 0;
  let count = 0;
  for (const name of names) {
    const file = await LegacyFileSystem.getInfoAsync(`${folder}${name}`).catch(() => null);
    if (file && file.exists && 'size' in file && typeof file.size === 'number') {
      bytes += file.size;
      count += 1;
    }
  }
  return { count, bytes };
}
