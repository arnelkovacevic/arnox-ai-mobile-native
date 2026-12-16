// Čitljiv sažetak poziva alata za donji prozor (čista logika, testira se u Jestu).
// Rezultat i ulaz su JSON tekst; ovdje se pretvaraju u sažetak i stavke, bez sirovog JSON-a u prikazu.
import type { ToolView } from '@/utils/interfaces';

export type SumKey =
  | 'sumNow'
  | 'sumFound'
  | 'sumNone'
  | 'sumSlots'
  | 'sumCreatedEvent' | 'sumDeletedEvent'
  | 'sumCreatedReminder'
  | 'sumWeb'
  | 'sumResult'
  | 'sumAttachment'
  | 'sumDone'
  | 'sumReceived'
  | 'sumItems'
  | 'sumFailed'
  | 'sumAllDay'
  | 'sumNoTitle';

// Prijevod sa parametrima (npr. t('sumFound', { count: 2 })).
export type Tr = (key: SumKey, vars?: Record<string, string | number>) => string;

export interface SummaryLine {
  title: string;
  subtitle?: string;
}

export interface KeyValue {
  label: string;
  value: string;
}

export interface ToolSummary {
  title: string;
  lines: SummaryLine[];
  inputs: KeyValue[];
  output: KeyValue[];
  error: string | null;
}

// Datumi i vremena u lokalnom formatu (npr. "02.12. 15:00"). Nevažeći ulaz ostaje takav.
export function formatDateTime(value: unknown): string {
  if (typeof value !== 'string') return String(value ?? '');
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// Raspon: "02.12. 15:00 – 16:00" (ili samo početak ako nema kraja).
export function formatRange(start: unknown, end: unknown, allDay: unknown, tr: Tr): string {
  if (allDay === true) return tr('sumAllDay');
  const from = formatDateTime(start);
  if (typeof end !== 'string') return from;
  const to = new Date(end);
  if (Number.isNaN(to.getTime())) return from;
  return `${from} – ${to.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

// Ulazni podaci i rezultat pretvoreni u parove "oznaka: vrijednost" (samo jednostavne vrijednosti).
const DATE_KEYS = new Set(['from', 'to', 'start', 'end', 'due']);

export function keyValues(obj: unknown): KeyValue[] {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return [];
  const out: KeyValue[] = [];
  for (const [key, raw] of Object.entries(obj as Record<string, unknown>)) {
    if (raw === null || raw === undefined) continue;
    if (typeof raw === 'object') {
      out.push({ label: key, value: Array.isArray(raw) ? String(raw.length) : '…' });
    } else if (DATE_KEYS.has(key)) {
      out.push({ label: key, value: formatDateTime(raw) });
    } else {
      out.push({ label: key, value: String(raw) });
    }
  }
  return out;
}

// Parsira JSON tekst; nevažeći tekst daje null (prikaz tada koristi sirovi tekst kao jedan red).
export function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asArray(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : [];
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

// Sažetak jednog poziva alata.
export function summarizeTool(tool: ToolView, tr: Tr): ToolSummary {
  const args = parseJson(tool.args);
  const result = parseJson(tool.result);
  const r = (typeof result === 'object' && result !== null ? result : {}) as Record<string, unknown>;
  const inputs = keyValues(args);
  const base = { inputs, error: tool.status === 'error' ? (tool.error ?? null) : null };

  if (tool.status === 'error') {
    return { ...base, title: tr('sumFailed'), lines: [], output: [] };
  }
  if (tool.status === 'running') {
    return { ...base, title: tr('sumDone'), lines: [], output: [] };
  }

  switch (tool.name) {
    case 'now':
      return {
        ...base,
        title: tr('sumNow'),
        lines: [{ title: `${str(r.date)} ${str(r.time)}`.trim(), subtitle: [str(r.weekday), str(r.timezone)].filter(Boolean).join(' · ') }],
        output: [],
      };

    case 'list_events': {
      const events = asArray(r.events);
      return {
        ...base,
        title: events.length === 0 ? tr('sumNone') : tr('sumFound', { count: events.length }),
        lines: events.map((e) => ({
          title: str(e.title, tr('sumNoTitle')),
          subtitle: [formatRange(e.start, e.end, e.allDay, tr), str(e.calendar)].filter(Boolean).join(' · '),
        })),
        output: [],
      };
    }

    case 'find_free_time': {
      const slots = asArray(r.slots);
      return {
        ...base,
        title: slots.length === 0 ? tr('sumNone') : tr('sumSlots', { count: slots.length }),
        lines: slots.map((s) => ({ title: formatRange(s.start, s.end, false, tr) })),
        output: [],
      };
    }

    case 'create_event': {
      const c = (typeof r.created === 'object' && r.created !== null ? r.created : {}) as Record<string, unknown>;
      return {
        ...base,
        title: tr('sumCreatedEvent'),
        lines: c.title === undefined ? [] : [{ title: str(c.title), subtitle: [formatRange(c.start, c.start, c.allDay, tr), str(c.calendar)].filter(Boolean).join(' · ') }],
        output: [],
      };
    }

    case 'delete_event': {
      const c = (typeof r.deleted === 'object' && r.deleted !== null ? r.deleted : {}) as Record<string, unknown>;
      return {
        ...base,
        title: tr('sumDeletedEvent'),
        lines: c.title === undefined ? [] : [{ title: str(c.title), subtitle: [formatRange(c.start, c.start, c.allDay, tr), str(c.calendar)].filter(Boolean).join(' · ') }],
        output: [],
      };
    }

    case 'list_reminders': {
      const items = asArray(r.reminders);
      return {
        ...base,
        title: items.length === 0 ? tr('sumNone') : tr('sumFound', { count: items.length }),
        lines: items.map((x) => ({
          title: str(x.title, tr('sumNoTitle')),
          subtitle: [x.due === null || x.due === undefined ? '' : formatDateTime(x.due), str(x.list)].filter(Boolean).join(' · '),
        })),
        output: [],
      };
    }

    case 'create_reminder': {
      const c = (typeof r.created === 'object' && r.created !== null ? r.created : {}) as Record<string, unknown>;
      return {
        ...base,
        title: tr('sumCreatedReminder'),
        lines: c.title === undefined ? [] : [{ title: str(c.title), subtitle: [formatDateTime(c.start), str(c.calendar)].filter(Boolean).join(' · ') }],
        output: [],
      };
    }

    case 'web_search': {
      const hits = asArray(r.results);
      return {
        ...base,
        title: hits.length === 0 ? tr('sumNone') : tr('sumWeb', { count: hits.length }),
        lines: hits.map((h) => ({ title: str(h.title, str(h.url)), subtitle: str(h.domain) })),
        output: [],
      };
    }

    case 'calc':
      return { ...base, title: tr('sumResult', { value: String(r.value ?? '') }), lines: [], output: [] };

    case 'describe_attachment':
    case 'read_rows':
    case 'read_pages':
    case 'search_attachment':
      return {
        ...base,
        title: tr('sumAttachment'),
        lines: [],
        output: typeof r.opis === 'string' ? [{ label: '', value: r.opis }] : keyValues(result),
      };

    default: {
      // Nepoznat alat: ne prikazuje se sirov rezultat (može sadržati tekst poruka). Samo naziv i broj stavki.
      const list = Object.values(r).find((v) => Array.isArray(v)) as unknown[] | undefined;
      return {
        ...base,
        title: tool.name,
        lines: [],
        output: [{ label: '', value: list ? tr('sumItems', { count: list.length }) : tr('sumReceived') }],
      };
    }
  }
}
