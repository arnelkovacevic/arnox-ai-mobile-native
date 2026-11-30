// Čista logika za priloge i dužinu poruke (testira se u Jestu).
// Server prihvata najviše 10 MB po fajlu; poruka može imati najviše 8000 znakova (limit servera).

export const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
export const MESSAGE_MAX_CHARS = 8000;
// Brojač znakova se prikazuje kad je tekst blizu limita.
export const COUNTER_FROM_CHARS = 7000;

export type PickCheck = { ok: true; kind: 'pdf' | 'csv' } | { ok: false; reason: 'type' | 'size' };

// Dozvoljeni su samo PDF i CSV (text/csv i text/plain se šalju kao CSV). Veličina do 10 MB.
export function checkPickedFile(mimeType: string, size: number | undefined): PickCheck {
  const mime = mimeType.toLowerCase();
  const kind = mime === 'application/pdf' ? 'pdf' : mime === 'text/csv' || mime === 'text/plain' ? 'csv' : null;
  if (!kind) return { ok: false, reason: 'type' };
  if (typeof size === 'number' && size > ATTACH_MAX_BYTES) return { ok: false, reason: 'size' };
  return { ok: true, kind };
}

// Dužina poruke: prikaz brojača i upozorenje, bez tihog skraćivanja.
export function messageLength(text: string): { chars: number; showCounter: boolean; tooLong: boolean } {
  const chars = text.length;
  return { chars, showCounter: chars >= COUNTER_FROM_CHARS, tooLong: chars > MESSAGE_MAX_CHARS };
}

// Oznaka mjesta prikazana u listi priloga: stranice (PDF) ili redovi (CSV).
export function unitsLabel(kind: 'pdf' | 'csv', units: number): { key: 'attachUnitsPages' | 'attachUnitsRows'; count: number } {
  return kind === 'pdf' ? { key: 'attachUnitsPages', count: units } : { key: 'attachUnitsRows', count: units };
}

// Greška uploada -> ključ prijevoda (sve nepoznato je opšta greška).
export function attachErrorKey(code: string):
  | 'attachErrNoText'
  | 'attachErrTooManyPages'
  | 'attachErrTooManyRows'
  | 'attachErrPdfInvalid'
  | 'attachErrCsvInvalid'
  | 'attachErrTooLarge'
  | 'attachErrType'
  | 'attachErrNetwork'
  | 'attachErrGeneric' {
  switch (code) {
    case 'no_text':
      return 'attachErrNoText';
    case 'too_many_pages':
      return 'attachErrTooManyPages';
    case 'too_many_rows':
      return 'attachErrTooManyRows';
    case 'pdf_invalid':
      return 'attachErrPdfInvalid';
    case 'csv_invalid':
      return 'attachErrCsvInvalid';
    case 'too_large':
      return 'attachErrTooLarge';
    case 'unsupported_type':
      return 'attachErrType';
    case 'network':
      return 'attachErrNetwork';
    default:
      return 'attachErrGeneric';
  }
}

// Veličina fajla za prikaz (KB ili MB).
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
