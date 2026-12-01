// Profil korisnika: provjere ulaza (čiste funkcije, testiraju se u Jestu/tsx-u).
// Ime i nadimak su tekst (trim, prazno briše vrijednost). Slika se provjerava po zaglavlju fajla, ne po ekstenziji.

export const NAME_MAX_CHARS = 80;
export const NICKNAME_MAX_CHARS = 40;
export const AVATAR_MAX_BYTES = 256 * 1024;

export type FieldResult = { ok: true; value: string | null } | { ok: false; reason: 'too_long' | 'invalid' };

// Ime ili nadimak: obrezan tekst. Prazno = null (briše vrijednost). Predugo = greška.
export function normalizeField(raw: unknown, maxChars: number): FieldResult {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid' };
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > maxChars) return { ok: false, reason: 'too_long' };
  // Kontrolni znakovi nisu dozvoljeni (ime se prikazuje u UI-ju i upisuje u log kao ID, ne kao tekst).
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return { ok: false, reason: 'invalid' };
  return { ok: true, value: trimmed };
}

// Stvarni tip slike po prvim bajtovima. Ekstenzija i Content-Type se ignorišu.
export function detectImageType(buf: Buffer): 'image/jpeg' | 'image/png' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  return null;
}
