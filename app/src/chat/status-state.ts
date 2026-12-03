// Statusna linija u chatu (čista logika, testira se u Jestu). Prikazuje se samo kategorija posla
// ("Provjeravam kalendar…"), nikad naziv alata, argumenti ni rezultat. Kategoriju šalje server.
export const STATUS_CATEGORIES = ['time', 'calendar', 'reminders', 'contacts', 'location', 'mail', 'excel', 'pdf', 'csv', 'file', 'web', 'generic'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

// Stanje linije: model razmišlja, ili radi alat date kategorije.
export type StatusState = { kind: 'thinking' } | { kind: 'queued' } | { kind: 'tool'; category: StatusCategory };

// Događaj "status" sa servera. Neispravan oblik se ignoriše (linija ostaje kakva jest).
export function parseStatusPayload(raw: unknown): StatusState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (p.kind === 'thinking') return { kind: 'thinking' };
  if (p.kind === 'queued') return { kind: 'queued' };
  if (p.kind === 'tool' && typeof p.category === 'string' && (STATUS_CATEGORIES as readonly string[]).includes(p.category)) {
    return { kind: 'tool', category: p.category as StatusCategory };
  }
  return null;
}

// Ključevi prijevoda za svaku kategoriju (bs, it, en, de).
export type StatusTextKey =
  | 'statusThinking'
  | 'statusQueued'
  | 'statusTime'
  | 'statusCalendar'
  | 'statusReminders'
  | 'statusContacts'
  | 'statusLocation'
  | 'statusMail'
  | 'statusExcel'
  | 'statusPdf'
  | 'statusCsv'
  | 'statusFile'
  | 'statusWeb'
  | 'statusGeneric';

const CATEGORY_KEY: Record<StatusCategory, StatusTextKey> = {
  time: 'statusTime',
  calendar: 'statusCalendar',
  reminders: 'statusReminders',
  contacts: 'statusContacts',
  location: 'statusLocation',
  mail: 'statusMail',
  excel: 'statusExcel',
  pdf: 'statusPdf',
  csv: 'statusCsv',
  file: 'statusFile',
  web: 'statusWeb',
  generic: 'statusGeneric',
};

// Tekst za stanje. Bez stanja (ili razmišljanje): "Razmišljam…".
export function statusTextKey(state: StatusState | null): StatusTextKey {
  if (state?.kind === 'queued') return 'statusQueued';
  if (state === null || state.kind === 'thinking') return 'statusThinking';
  return CATEGORY_KEY[state.category];
}
