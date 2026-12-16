// Most između servera i telefona za kalendar. Telefon drži dugi zahtjev (long-poll) i čeka zahtjeve;
// server šalje zahtjev, telefon odgovara. Događaji se NE spremaju: postoje samo dok traje jedan poziv.
// Bez telefona koji čeka, zahtjev odmah vraća grešku (nikad tiha prazna lista). Timeout je 10 s.
import { randomUUID } from 'node:crypto';

export const BRIDGE_TIMEOUT_MS = 10_000;
export const BRIDGE_POLL_MS = 20_000;
export const UNAVAILABLE = 'calendar_unavailable';

export type BridgeOp = 'list_events' | 'create_event' | 'get_event' | 'delete_event' | 'list_reminders' | 'create_reminder' | 'search_contacts' | 'get_location';

export interface BridgeRequest {
  id: string;
  op: BridgeOp;
  params: Record<string, unknown>;
}

export interface BridgeEvent {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  calendar: string;
  // Id događaja na telefonu (za brisanje) i je li dio serije. Starije verzije aplikacije ih ne šalju.
  id?: string;
  recurring?: boolean;
}

export interface BridgeReminder {
  title: string;
  due: string | null;
  list: string;
}

// Trenutna pozicija telefona: koordinate (zaokružene na ~1 m), tačnost u metrima i trenutak očitavanja.
export interface BridgeLocation {
  lat: number;
  lon: number;
  accuracy: number | null;
  at: string;
}

// Kontakt: ime, telefoni i e-mail adrese. Ništa drugo (bilješke, adrese, slike se ne šalju).
export interface BridgeContact {
  name: string;
  phones: string[];
  emails: string[];
}

// Odgovor telefona: lista događaja, lista podsjetnika ili potvrda kreiranog zapisa (događaj ili podsjetnik).
export type BridgeReply =
  | { ok: true; events: BridgeEvent[] }
  | { ok: true; reminders: BridgeReminder[] }
  | { ok: true; created: BridgeCreated }
  | { ok: true; contacts: BridgeContact[] }
  | { ok: true; location: BridgeLocation }
  | { ok: false; error: string };

export interface BridgeCreated {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  calendar: string;
}

interface PendingRequest {
  userId: number;
  resolve: (reply: BridgeReply) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class CalendarBridge {
  // Telefon koji trenutno čeka zahtjeve (po korisniku). Samo jedan po korisniku.
  private readonly pollers = new Map<number, (requests: BridgeRequest[]) => void>();
  private readonly pending = new Map<string, PendingRequest>();

  constructor(
    private readonly timeoutMs: number = BRIDGE_TIMEOUT_MS,
    private readonly pollMs: number = BRIDGE_POLL_MS
  ) {}

  // Telefon čeka zahtjeve. Vraća odmah ako ih ima, inače prazan niz posle pollMs.
  poll(userId: number): Promise<BridgeRequest[]> {
    return new Promise<BridgeRequest[]>((resolve) => {
      // Stari čekalac istog korisnika dobija prazan odgovor (telefon je ponovo pokrenuo čekanje).
      this.pollers.get(userId)?.([]);
      const finish = (requests: BridgeRequest[]) => {
        clearTimeout(timer);
        if (this.pollers.get(userId) === finish) this.pollers.delete(userId);
        resolve(requests);
      };
      const timer = setTimeout(() => finish([]), this.pollMs);
      this.pollers.set(userId, finish);
    });
  }

  // Zahtjev telefonu. Bez čekajućeg telefona: odmah greška.
  request(userId: number, op: BridgeOp, params: Record<string, unknown>): Promise<BridgeReply> {
    const poller = this.pollers.get(userId);
    if (!poller) return Promise.resolve({ ok: false, error: UNAVAILABLE });
    const id = randomUUID();
    return new Promise<BridgeReply>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: UNAVAILABLE });
      }, this.timeoutMs);
      this.pending.set(id, { userId, resolve, timer });
      poller([{ id, op, params }]);
    });
  }

  // Odgovor telefona. Prihvata se samo za vlastiti zahtjev; false za tuđi ili istekao.
  respond(userId: number, id: string, reply: BridgeReply): boolean {
    const p = this.pending.get(id);
    if (!p || p.userId !== userId) return false;
    clearTimeout(p.timer);
    this.pending.delete(id);
    p.resolve(reply);
    return true;
  }
}

const MAX_TEXT = 200;
export const MAX_EVENT_ID = 300;
const MAX_REPLY_EVENTS = 500;
const MAX_REPLY_CONTACTS = 50;
const MAX_PER_CONTACT = 10;
const MAX_CONTACT_FIELD = 200;

// Provjera odgovora telefona: tačan oblik, tekst ograničen, nema dodatnih polja (bilješke, pozvani, lokacija
// i slično se ne prihvataju ni ne čuvaju). Vraća null za neispravan odgovor.
export function parseBridgeReply(body: { ok: unknown; events?: unknown; error?: unknown; created?: unknown; reminders?: unknown; contacts?: unknown; location?: unknown }): BridgeReply | null {
  if (body.ok === false) {
    if (typeof body.error !== 'string' || body.error.length > MAX_TEXT) return null;
    return { ok: false, error: body.error };
  }
  if (body.created !== undefined) {
    const c = body.created as Record<string, unknown>;
    if (typeof c !== 'object' || c === null) return null;
    if (typeof c.title !== 'string' || c.title.length > MAX_TEXT) return null;
    if (typeof c.start !== 'string' || typeof c.end !== 'string' || c.start.length > 40 || c.end.length > 40) return null;
    if (typeof c.allDay !== 'boolean') return null;
    if (typeof c.calendar !== 'string' || c.calendar.length > MAX_TEXT) return null;
    return { ok: true, created: { title: c.title, start: c.start, end: c.end, allDay: c.allDay, calendar: c.calendar } };
  }
  if (body.location !== undefined) {
    const l = body.location as Record<string, unknown>;
    if (typeof l !== 'object' || l === null) return null;
    if (typeof l.lat !== 'number' || !Number.isFinite(l.lat) || l.lat < -90 || l.lat > 90) return null;
    if (typeof l.lon !== 'number' || !Number.isFinite(l.lon) || l.lon < -180 || l.lon > 180) return null;
    if (l.accuracy !== null && (typeof l.accuracy !== 'number' || !Number.isFinite(l.accuracy) || l.accuracy < 0)) return null;
    if (typeof l.at !== 'string' || l.at.length > 40) return null;
    return { ok: true, location: { lat: l.lat, lon: l.lon, accuracy: l.accuracy as number | null, at: l.at } };
  }
  if (body.contacts !== undefined) {
    if (!Array.isArray(body.contacts) || body.contacts.length > MAX_REPLY_CONTACTS) return null;
    const contacts: BridgeContact[] = [];
    for (const raw of body.contacts) {
      if (typeof raw !== 'object' || raw === null) return null;
      const c = raw as Record<string, unknown>;
      if (typeof c.name !== 'string' || c.name.length > MAX_TEXT) return null;
      if (!Array.isArray(c.phones) || c.phones.length > MAX_PER_CONTACT) return null;
      if (!Array.isArray(c.emails) || c.emails.length > MAX_PER_CONTACT) return null;
      if (!c.phones.every((p) => typeof p === 'string' && p.length <= MAX_CONTACT_FIELD)) return null;
      if (!c.emails.every((e) => typeof e === 'string' && e.length <= MAX_CONTACT_FIELD)) return null;
      contacts.push({ name: c.name, phones: c.phones as string[], emails: c.emails as string[] });
    }
    return { ok: true, contacts };
  }
  if (body.reminders !== undefined) {
    if (!Array.isArray(body.reminders) || body.reminders.length > MAX_REPLY_EVENTS) return null;
    const reminders: BridgeReminder[] = [];
    for (const raw of body.reminders) {
      if (typeof raw !== 'object' || raw === null) return null;
      const r = raw as Record<string, unknown>;
      if (typeof r.title !== 'string' || r.title.length > MAX_TEXT) return null;
      if (r.due !== null && (typeof r.due !== 'string' || r.due.length > 40)) return null;
      if (typeof r.list !== 'string' || r.list.length > MAX_TEXT) return null;
      reminders.push({ title: r.title, due: r.due as string | null, list: r.list });
    }
    return { ok: true, reminders };
  }
  if (!Array.isArray(body.events) || body.events.length > MAX_REPLY_EVENTS) return null;
  const events: BridgeEvent[] = [];
  for (const raw of body.events) {
    if (typeof raw !== 'object' || raw === null) return null;
    const e = raw as Record<string, unknown>;
    if (typeof e.title !== 'string' || e.title.length > MAX_TEXT) return null;
    if (typeof e.start !== 'string' || typeof e.end !== 'string' || e.start.length > 40 || e.end.length > 40) return null;
    if (typeof e.allDay !== 'boolean') return null;
    if (typeof e.calendar !== 'string' || e.calendar.length > MAX_TEXT) return null;
    if (e.id !== undefined && (typeof e.id !== 'string' || e.id.length > MAX_EVENT_ID)) return null;
    if (e.recurring !== undefined && typeof e.recurring !== 'boolean') return null;
    events.push({
      title: e.title,
      start: e.start,
      end: e.end,
      allDay: e.allDay,
      calendar: e.calendar,
      ...(e.id !== undefined ? { id: e.id } : {}),
      ...(e.recurring !== undefined ? { recurring: e.recurring } : {}),
    });
  }
  return { ok: true, events };
}
