// Biranje fajla za prilog. Native biranje dozvoljava samo jedan aktivan poziv: dok je prethodni u toku,
// novi poziv baca "Different document picking in progress". Zato se poziv ovdje čuva i odbija dok je aktivan.
import * as DocumentPicker from 'expo-document-picker';

// Dozvoljeni tipovi: PDF, CSV (i tekstualni CSV) i XLSX.
export const PICK_MIME_TYPES = [
  'application/pdf',
  'text/csv',
  'text/comma-separated-values',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

// Koliko čekamo da se prozor (plus list) zatvori prije otvaranja sistemskog izbora.
export const PICK_SETTLE_MS = 300;

// Ime fajla za prikaz: ime iz picker-a, a ako nedostaje, "Prilog-<datum>.<ekstenzija>" (ekstenzija po vrsti).
export function displayNameFor(pickedName: string | undefined, mimeType: string, now: Date = new Date()): string {
  const trimmed = (pickedName ?? '').trim();
  if (trimmed.length > 0) return trimmed;
  const m = mimeType.toLowerCase();
  const ext = m === 'application/pdf' ? 'pdf' : m === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ? 'xlsx' : 'csv';
  const date = now.toISOString().slice(0, 10);
  return `Prilog-${date}.${ext}`;
}

export type PickOutcome =
  | { status: 'picked'; file: { uri: string; name: string; mimeType: string; size: number | undefined } }
  | { status: 'canceled' }
  | { status: 'busy' }
  | { status: 'error' };

let inFlight = false;

export function isPickInFlight(): boolean {
  return inFlight;
}

// Native greška kad je prethodni izbor još otvoren.
export function isInProgressError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes('Different document picking in progress');
}

const defaultWait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Jedan izbor u isto vrijeme. Zastavica se uvijek vraća u `finally` (izbor, otkaz ili greška).
export async function pickDocument(wait: (ms: number) => Promise<void> = defaultWait): Promise<PickOutcome> {
  if (inFlight) return { status: 'busy' };
  inFlight = true;
  try {
    await wait(PICK_SETTLE_MS);
    const res = await DocumentPicker.getDocumentAsync({
      type: PICK_MIME_TYPES,
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled || res.assets.length === 0) return { status: 'canceled' };
    const asset = res.assets[0];
    return { status: 'picked', file: { uri: asset.uri, name: displayNameFor(asset.name, asset.mimeType ?? ''), mimeType: asset.mimeType ?? '', size: asset.size } };
  } catch (err) {
    return isInProgressError(err) ? { status: 'busy' } : { status: 'error' };
  } finally {
    inFlight = false;
  }
}
