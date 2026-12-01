// Smanjivanje slike profila na telefonu prije slanja. Server ostaje na limitu 256 KB.
// Pravila: ulaz do 15 MB; najduža strana 512 px (odnos stranica se zadržava); JPEG; kvalitet 0,8, pa 0,6, pa 0,4.
// Slika koja je već mala i lagana prolazi bez promjene. Logika je odvojena od native modula (testira se u Jestu).
import * as ImageManipulator from 'expo-image-manipulator';
import * as LegacyFileSystem from 'expo-file-system/legacy';

export const INPUT_MAX_BYTES = 15 * 1024 * 1024;
export const AVATAR_TARGET_BYTES = 256 * 1024;
export const AVATAR_MAX_SIDE = 512;
export const QUALITY_STEPS = [0.8, 0.6, 0.4] as const;

export interface AvatarInput {
  uri: string;
  width: number;
  height: number;
  fileSize: number | null;
  mimeType: string | null;
}

export type ResizeResult = { ok: true; uri: string; mime: string } | { ok: false; reason: 'too_large_input' | 'cannot_shrink' };

// Zavisnosti (native modul i sistem fajlova). U testima se zamjenjuju.
export interface ResizeDeps {
  manipulate(uri: string, resize: { width?: number; height?: number } | null, compress: number): Promise<{ uri: string }>;
  fileSize(uri: string): Promise<number | null>;
}

export const realResizeDeps: ResizeDeps = {
  async manipulate(uri, resize, compress) {
    const actions = resize ? [{ resize }] : [];
    const res = await ImageManipulator.manipulateAsync(uri, actions, { compress, format: ImageManipulator.SaveFormat.JPEG });
    return { uri: res.uri };
  },
  async fileSize(uri) {
    const info = await LegacyFileSystem.getInfoAsync(uri);
    return info.exists && typeof info.size === 'number' ? info.size : null;
  },
};

// Dimenzije za smanjivanje: samo najduža strana, pa se druga računa po odnosu. Null ako nije potrebno.
export function resizeFor(width: number, height: number): { width?: number; height?: number } | null {
  if (width <= 0 || height <= 0) return null;
  if (Math.max(width, height) <= AVATAR_MAX_SIDE) return null;
  return width >= height ? { width: AVATAR_MAX_SIDE } : { height: AVATAR_MAX_SIDE };
}

export async function prepareAvatar(input: AvatarInput, deps: ResizeDeps = realResizeDeps): Promise<ResizeResult> {
  if (input.fileSize !== null && input.fileSize > INPUT_MAX_BYTES) return { ok: false, reason: 'too_large_input' };
  const resize = resizeFor(input.width, input.height);
  const originalMime = input.mimeType ?? 'image/jpeg';

  // Mala slika (ni dimenzija ni veličina nisu prevelike): prolazi bez promjene.
  if (resize === null && input.fileSize !== null && input.fileSize <= AVATAR_TARGET_BYTES) {
    return { ok: true, uri: input.uri, mime: originalMime };
  }

  for (const quality of QUALITY_STEPS) {
    const out = await deps.manipulate(input.uri, resize, quality);
    const size = await deps.fileSize(out.uri);
    if (size !== null && size <= AVATAR_TARGET_BYTES) return { ok: true, uri: out.uri, mime: 'image/jpeg' };
  }
  return { ok: false, reason: 'cannot_shrink' };
}
