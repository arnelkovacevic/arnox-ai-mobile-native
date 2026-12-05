// Slike u chatu: provjera tipa po sadržaju (magic bytes), base64 i granice. HEIC se odbija (pretvara se na telefonu).
// Sadržaj slike se nikad ne loguje; greške su kodovi iz registra IMAGE_ERROR_CODES.

// Najviše 10 MB sirovih bajtova po slici.
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
// Najviše slika uz jednu poruku.
export const IMAGE_MAX_PER_MESSAGE = 3;
export const IMAGE_MIMES = ['image/jpeg', 'image/png'] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];

// Registar kodova grešaka za upload slika (isti obrazac kao WEB_ERROR_CODES).
export const IMAGE_ERROR_CODES = ['invalid_request', 'unsupported_type', 'image_mismatch', 'too_large', 'bad_data'] as const;
export type ImageErrorCode = (typeof IMAGE_ERROR_CODES)[number];

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Tip prema sadržaju (ne prema nazivu ni prema zaglavlju). null za sve ostalo (npr. HEIC).
export function detectImageMime(buf: Buffer): ImageMime | null {
  if (buf.length >= JPEG_MAGIC.length && buf.subarray(0, JPEG_MAGIC.length).equals(JPEG_MAGIC)) return 'image/jpeg';
  if (buf.length >= PNG_MAGIC.length && buf.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) return 'image/png';
  return null;
}

// Stroga base64 provjera: samo ispravni znakovi, dužina djeljiva sa 4, i tačno se vraća isti tekst.
export function decodeBase64Strict(s: string): Buffer | null {
  if (s.length === 0 || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return null;
  const buf = Buffer.from(s, 'base64');
  return buf.toString('base64') === s ? buf : null;
}

export type ImageParseResult =
  | { ok: true; mime: ImageMime; data: Buffer; name: string }
  | { ok: false; status: number; code: ImageErrorCode };

// Provjera tijela zahtjeva { data: base64, mime }. Ništa se ne čuva dok sve nije u redu.
// Ime slike iz aplikacije (npr. Photo-2026-12-04_13-03-21.jpg). Dozvoljena su slova, brojevi, tačka, crtica i donja crta;
// sve ostalo se briše, a predugačko se skraćuje. Prazno ili neispravno ime ide na zadano.
export function cleanImageName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  // Vodeće tačke se brišu (ime ne smije biti skriveni fajl ili putanja).
  const clean = raw.replace(/[^A-Za-z0-9._-]/g, '').replace(/^\.+/, '');
  const ext = /\.(jpe?g|png)$/i.exec(clean)?.[0];
  if (!ext) return fallback;
  // Skraćuje se osnovni dio, a ekstenzija ostaje.
  const base = clean.slice(0, clean.length - ext.length).slice(0, 120 - ext.length);
  return base.length > 0 ? base + ext : fallback;
}

export function parseImageUpload(body: unknown): ImageParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, status: 400, code: 'invalid_request' };
  const b = body as Record<string, unknown>;
  if (typeof b.mime !== 'string' || !(IMAGE_MIMES as readonly string[]).includes(b.mime)) return { ok: false, status: 415, code: 'unsupported_type' };
  if (typeof b.data !== 'string') return { ok: false, status: 400, code: 'invalid_request' };
  const data = decodeBase64Strict(b.data);
  if (data === null) return { ok: false, status: 400, code: 'bad_data' };
  if (data.length > IMAGE_MAX_BYTES) return { ok: false, status: 413, code: 'too_large' };
  const real = detectImageMime(data);
  if (real === null || real !== b.mime) return { ok: false, status: 415, code: 'image_mismatch' };
  const name = cleanImageName(b.name, real === 'image/png' ? 'slika.png' : 'slika.jpg');
  return { ok: true, mime: real, data, name };
}
