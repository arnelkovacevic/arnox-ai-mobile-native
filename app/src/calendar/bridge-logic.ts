// Čista logika obrade zahtjeva kalendara na telefonu (bez native modula, testira se u Jestu).
// Telefon poštuje dozvolu "Čitanje" i izbor kalendara PRIJE nego što išta vrati (dvostruka zaštita).
// Vraća se samo: id, naslov, početak, kraj, je li cijeli dan, je li dio serije i naziv kalendara. Ništa drugo.

export const MAX_RANGE_DAYS = 31;
export const MAX_EVENTS = 500;
const DAY_MS = 86400000;
const TEXT_MAX = 200;

export type ReadMode = 'never' | 'ask' | 'always';

export interface PhoneCalendar {
  id: string;
  title: string;
  sourceName: string;
  allowsModifications?: boolean;
}

export interface ExcludeItem {
  account_name: string;
  calendar_name: string;
}

export interface PhoneEvent {
  title: string;
  startDate: string | Date;
  endDate: string | Date;
  allDay: boolean;
  calendarId: string;
  id?: string;
  recurring?: boolean;
}

export interface SafeEvent {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  calendar: string;
  // Id događaja i je li dio serije (potrebno za brisanje).
  id?: string;
  recurring?: boolean;
}

// Podsjetnik bez bilješki i bez ostalih polja: naslov, rok (ili null) i naziv liste.
export interface SafeReminder {
  title: string;
  due: string | null;
  list: string;
}

// Kontakt koji se šalje serveru: ime, telefoni i e-mail adrese.
export interface SafeContactOut {
  name: string;
  phones: string[];
  emails: string[];
}

export type BridgeAnswer =
  | { ok: true; events: SafeEvent[] }
  | { ok: true; reminders: SafeReminder[] }
  | { ok: true; created: SafeEvent }
  | { ok: true; contacts: SafeContactOut[] }
  | { ok: true; location: { lat: number; lon: number; accuracy: number | null; at: string } }
  | { ok: false; error: string };

// Kalendar je isključen ako je u listi isključenih (nalog i naziv se poklapaju).
export function isExcluded(cal: PhoneCalendar, exclude: ExcludeItem[]): boolean {
  return exclude.some((e) => e.account_name === cal.sourceName && e.calendar_name === cal.title);
}

// Id-jevi kalendara koji ulaze u upit (uključeni).
export function includedCalendarIds(calendars: PhoneCalendar[], exclude: ExcludeItem[]): string[] {
  return calendars.filter((c) => !isExcluded(c, exclude)).map((c) => c.id);
}

// Siguran oblik događaja: samo dozvoljena polja, tekst ograničen.
export function toSafeEvent(e: PhoneEvent, calendarTitleById: Map<string, string>): SafeEvent | null {
  const start = new Date(e.startDate);
  const end = new Date(e.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return {
    title: String(e.title ?? '').slice(0, TEXT_MAX),
    start: start.toISOString(),
    end: end.toISOString(),
    allDay: e.allDay === true,
    calendar: (calendarTitleById.get(e.calendarId) ?? '').slice(0, TEXT_MAX),
    ...(e.id ? { id: e.id } : {}),
    ...(e.recurring ? { recurring: true } : {}),
  };
}

// Zahtjev "list_events" obrađen na telefonu: provjera dozvole, raspona i izbora kalendara.
export interface HandlerDeps {
  readMode(): Promise<ReadMode>;
  exclude(): Promise<ExcludeItem[]>;
  listCalendars(): Promise<PhoneCalendar[]>;
  getEvents(calendarIds: string[], from: Date, to: Date): Promise<PhoneEvent[]>;
}

export async function answerListEvents(params: Record<string, unknown>, deps: HandlerDeps): Promise<BridgeAnswer> {
  if ((await deps.readMode()) === 'never') return { ok: false, error: 'čitanje kalendara je isključeno' };
  const from = typeof params.from === 'string' ? Date.parse(params.from) : NaN;
  const to = typeof params.to === 'string' ? Date.parse(params.to) : NaN;
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return { ok: false, error: 'neispravan raspon' };
  if (to - from > MAX_RANGE_DAYS * DAY_MS) return { ok: false, error: 'raspon je predug' };

  const calendars = await deps.listCalendars();
  const exclude = await deps.exclude();
  const ids = includedCalendarIds(calendars, exclude);
  if (ids.length === 0) return { ok: true, events: [] };

  const titles = new Map(calendars.map((c) => [c.id, c.title]));
  const raw = await deps.getEvents(ids, new Date(from), new Date(to));
  const events: SafeEvent[] = [];
  for (const e of raw.slice(0, MAX_EVENTS)) {
    const safe = toSafeEvent(e, titles);
    if (safe) events.push(safe);
  }
  return { ok: true, events };
}

// Upis događaja: provjera dozvole, naslova, vremena i kalendara za pisanje. Podsjetnici dolaze sa servera.
export interface CreateDeps {
  writeMode(): Promise<ReadMode>;
  listCalendars(): Promise<PhoneCalendar[]>;
  createEvent(calendarId: string, details: { title: string; startDate: Date; endDate: Date; allDay: boolean; alarms: { relativeOffset: number }[] }): Promise<string>;
}

export async function answerCreateEvent(params: Record<string, unknown>, deps: CreateDeps): Promise<BridgeAnswer> {
  if ((await deps.writeMode()) === 'never') return { ok: false, error: 'pisanje u kalendar je isključeno' };
  const title = typeof params.title === 'string' ? params.title.trim() : '';
  if (title.length === 0 || title.length > TEXT_MAX || /[\u0000-\u001f\u007f]/.test(title)) return { ok: false, error: 'neispravan naslov' };
  const start = typeof params.start === 'string' ? Date.parse(params.start) : NaN;
  const end = typeof params.end === 'string' ? Date.parse(params.end) : NaN;
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return { ok: false, error: 'neispravno vrijeme' };
  const alarmsIn = Array.isArray(params.alarms) ? params.alarms : [];
  const alarms = alarmsIn.filter((a): a is number => typeof a === 'number' && a <= 0 && a >= -10080).map((relativeOffset) => ({ relativeOffset }));

  const writable = (await deps.listCalendars()).filter((c) => c.allowsModifications === true);
  const write = params.write as { account_name?: unknown; calendar_name?: unknown } | null;
  let target = writable.find((c) => write && c.sourceName === write.account_name && c.title === write.calendar_name);
  // Bez izabranog kalendara: prvi Gmail koji se može mijenjati, pa prvi koji se može mijenjati.
  target ??= writable.find((c) => c.sourceName.toLowerCase().includes('gmail')) ?? writable[0];
  if (!target) return { ok: false, error: 'nema kalendara u koji se može pisati' };

  const allDay = params.allDay === true;
  const id = await deps.createEvent(target.id, { title, startDate: new Date(start), endDate: new Date(end), allDay, alarms });
  if (!id) return { ok: false, error: 'događaj nije upisan' };
  return {
    ok: true,
    created: {
      title,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      allDay,
      calendar: target.title.slice(0, TEXT_MAX),
    },
  };
}

// Jedan događaj po id-ju i početku: "get_event" ga samo vraća (za prozor dozvole), "delete_event" ga briše.
// Briše se samo taj termin, samo iz uključenog kalendara koji se smije mijenjati.
export interface DeleteDeps extends HandlerDeps {
  deleteMode(): Promise<ReadMode>;
  deleteEvent(event: PhoneEvent & { id: string }): Promise<void>;
}

export async function answerOneEvent(params: Record<string, unknown>, deps: DeleteDeps, remove: boolean): Promise<BridgeAnswer> {
  if ((await deps.deleteMode()) === 'never') return { ok: false, error: 'brisanje iz kalendara je isključeno' };
  if ((await deps.readMode()) === 'never') return { ok: false, error: 'čitanje kalendara je isključeno' };
  const id = typeof params.id === 'string' ? params.id : '';
  const start = typeof params.start === 'string' ? Date.parse(params.start) : NaN;
  if (id.length === 0 || Number.isNaN(start)) return { ok: false, error: 'neispravan događaj' };

  const calendars = await deps.listCalendars();
  const ids = includedCalendarIds(calendars, await deps.exclude());
  if (ids.length === 0) return { ok: false, error: 'događaj nije pronađen' };
  const find = async () =>
    (await deps.getEvents(ids, new Date(start - DAY_MS), new Date(start + DAY_MS))).find(
      (e) => e.id === id && new Date(e.startDate).getTime() === start
    );
  const event = await find();
  const safe = event ? toSafeEvent(event, new Map(calendars.map((c) => [c.id, c.title]))) : null;
  if (!event || !safe) return { ok: false, error: 'događaj nije pronađen' };
  if (calendars.find((c) => c.id === event.calendarId)?.allowsModifications !== true) {
    return { ok: false, error: 'kalendar je samo za čitanje' };
  }
  if (remove) {
    await deps.deleteEvent({ ...event, id });
    // Telefon ne javlja uvijek grešku, pa se provjerava da događaja više nema.
    if (await find()) return { ok: false, error: 'događaj nije obrisan' };
  }
  return { ok: true, events: [safe] };
}
