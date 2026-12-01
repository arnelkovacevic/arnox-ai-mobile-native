// Čista logika za priloge i dužinu poruke (testira se u Jestu).
// Server prihvata najviše 10 MB po fajlu; poruka može imati najviše 8000 znakova (limit servera).

export const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
export const MESSAGE_MAX_CHARS = 8000;
// Brojač znakova se prikazuje kad je tekst blizu limita.
export const COUNTER_FROM_CHARS = 7000;

export type PickCheck = { ok: true; kind: 'pdf' | 'csv' | 'xlsx' } | { ok: false; reason: 'type' | 'size' };

// Dozvoljeni su PDF, CSV (text/csv, text/comma-separated-values, text/plain) i XLSX. Veličina do 10 MB.
export function checkPickedFile(mimeType: string, size: number | undefined): PickCheck {
  const mime = mimeType.toLowerCase();
  const kind =
    mime === 'application/pdf'
      ? 'pdf'
      : mime === 'text/csv' || mime === 'text/comma-separated-values' || mime === 'text/plain'
        ? 'csv'
        : mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          ? 'xlsx'
          : null;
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
export function unitsLabel(kind: 'pdf' | 'csv' | 'xlsx', units: number): { key: 'attachUnitsPages' | 'attachUnitsRows'; count: number } {
  return kind === 'pdf' ? { key: 'attachUnitsPages', count: units } : { key: 'attachUnitsRows', count: units };
}

// Greška uploada -> ključ prijevoda (sve nepoznato je opšta greška).
export function attachErrorKey(code: string):
  | 'attachErrNoText'
  | 'attachErrTooManyPages'
  | 'attachErrTooManyRows'
  | 'attachErrPdfInvalid'
  | 'attachErrCsvInvalid'
  | 'attachErrXlsxInvalid'
  | 'attachErrTooManySheets'
  | 'attachErrTooLarge'
  | 'attachErrType'
  | 'attachErrNetwork'
  | 'attachErrTimeout'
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
    case 'xlsx_invalid':
      return 'attachErrXlsxInvalid';
    case 'too_many_sheets':
      return 'attachErrTooManySheets';
    case 'too_large':
      return 'attachErrTooLarge';
    case 'unsupported_type':
      return 'attachErrType';
    case 'network':
      return 'attachErrNetwork';
    case 'timeout':
      return 'attachErrTimeout';
    default:
      return 'attachErrGeneric';
  }
}

// Poruka za grešku priloga. Nepoznata greška servera prikazuje se sa kodom servera (npr. "server_error: xyz"),
// a ne kao "nema veze". Tip je labav da bi se mogao koristiti i sa greškama koje nisu iz uploada.
export function attachErrorText(err: unknown, t: (key: never) => string): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : 'server_error';
  const detail = typeof err === 'object' && err !== null && 'detail' in err ? (err as { detail?: unknown }).detail : undefined;
  const key = attachErrorKey(code);
  const base = (t as (key: string) => string)(key);
  // Poznati kodovi imaju svoju poruku; za ostale se dodaje kod servera radi prijave greške.
  return key === 'attachErrGeneric' && typeof detail === 'string' && detail.length > 0 ? `${base} (${detail})` : base;
}

// Veličina fajla za prikaz (KB ili MB).
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
