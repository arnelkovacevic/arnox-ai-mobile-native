// Priprema slike za upload: najduža strana najviše 1024 px, JPEG kvalitet 0.8, base64 (samo na telefonu).
// Slika koja i poslije toga prelazi 10 MB se odbija na klijentu (server ima isti limit).
import * as ImageManipulator from 'expo-image-manipulator';

export const IMAGE_MAX_SIDE = 1024;
export const IMAGE_COMPRESS = 0.8;
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

// Dimenzije za smanjenje (null kad slika već staje u 1024 px ili dimenzije nisu poznate).
export function resizeTarget(width: number | undefined, height: number | undefined): { width?: number; height?: number } | null {
  if (!width || !height) return null;
  if (Math.max(width, height) <= IMAGE_MAX_SIDE) return null;
  return width >= height ? { width: IMAGE_MAX_SIDE } : { height: IMAGE_MAX_SIDE };
}

// Približna veličina sirovih bajtova iz base64 teksta.
export function base64Bytes(data: string): number {
  return Math.floor((data.length * 3) / 4);
}

// Priprema: smanjenje, JPEG i base64. Vraća tekst bez data-URL prefiksa.
export async function prepareImage(uri: string, width: number | undefined, height: number | undefined): Promise<{ data: string; mime: 'image/jpeg' }> {
  const resize = resizeTarget(width, height);
  const actions = resize ? [{ resize }] : [];
  const res = await ImageManipulator.manipulateAsync(uri, actions, {
    compress: IMAGE_COMPRESS,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  if (!res.base64) throw new Error('image_prepare_failed');
  return { data: res.base64, mime: 'image/jpeg' };
}
