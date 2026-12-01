// Čista logika podsjetnika (Promemoria / Podsjetnici) na telefonu, bez native modula (testira se u Jestu).
// Isto pravilo kao kod kalendara: dozvola se provjerava PRIJE svega, vraća se samo dozvoljeno polje.
import type { BridgeAnswer, PhoneCalendar, ReadMode, SafeReminder } from '@/calendar/bridge-logic';

const DAY_MS = 86400000;
const MAX_RANGE_DAYS = 31;
const MAX_REMINDERS = 500;
const TEXT_MAX = 200;

export interface PhoneReminder {
  title: string;
  due: string | Date | null;
  listId: string;
}

export interface ListReminderDeps {
  readMode(): Promise<ReadMode>;
  lists(): Promise<PhoneCalendar[]>;
  // Nedovršeni podsjetnici čiji rok pada u raspon, po listama.
  fetch(listIds: string[], from: Date, to: Date): Promise<PhoneReminder[]>;
}

export async function answerListReminders(params: Record<string, unknown>, deps: ListReminderDeps): Promise<BridgeAnswer> {
  if ((await deps.readMode()) === 'never') return { ok: false, error: 'čitanje podsjetnika je isključeno' };
  const from = typeof params.from === 'string' ? Date.parse(params.from) : NaN;
  const to = typeof params.to === 'string' ? Date.parse(params.to) : NaN;
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return { ok: false, error: 'neispravan raspon' };
  if (to - from > MAX_RANGE_DAYS * DAY_MS) return { ok: false, error: 'raspon je predug' };

  const lists = await deps.lists();
  if (lists.length === 0) return { ok: true, reminders: [] };
  const titles = new Map(lists.map((l) => [l.id, l.title]));
  const raw = await deps.fetch(lists.map((l) => l.id), new Date(from), new Date(to));

  const reminders: SafeReminder[] = [];
  for (const r of raw) {
    if (reminders.length >= MAX_REMINDERS) break;
    const due = r.due === null ? NaN : new Date(r.due).getTime();
    // Bez roka ili rok van raspona: ne ide modelu (pitanje je "šta je za taj dan").
    if (Number.isNaN(due) || due < from || due >= to) continue;
    reminders.push({
      title: String(r.title ?? '').slice(0, TEXT_MAX),
      due: new Date(due).toISOString(),
      list: (titles.get(r.listId) ?? '').slice(0, TEXT_MAX),
    });
  }
  return { ok: true, reminders };
}

export interface CreateReminderDeps {
  writeMode(): Promise<ReadMode>;
  lists(): Promise<PhoneCalendar[]>;
  createReminder(listId: string, details: { title: string; due: Date; alarms: { relativeOffset: number }[] }): Promise<string>;
}

export async function answerCreateReminder(params: Record<string, unknown>, deps: CreateReminderDeps): Promise<BridgeAnswer> {
  if ((await deps.writeMode()) === 'never') return { ok: false, error: 'pisanje podsjetnika je isključeno' };
  const title = typeof params.title === 'string' ? params.title.trim() : '';
  if (title.length === 0 || title.length > TEXT_MAX || /[\u0000-\u001f\u007f]/.test(title)) return { ok: false, error: 'neispravan naslov' };
  const due = typeof params.due === 'string' ? Date.parse(params.due) : NaN;
  if (Number.isNaN(due)) return { ok: false, error: 'neispravan rok' };
  const alarms = (Array.isArray(params.alarms) ? params.alarms : [])
    .filter((a): a is number => typeof a === 'number' && a <= 0 && a >= -10080)
    .map((relativeOffset) => ({ relativeOffset }));

  const writable = (await deps.lists()).filter((l) => l.allowsModifications === true);
  const write = params.write as { list_name?: unknown } | null;
  // Lista koju je korisnik izabrao; inače prva lista koja se može mijenjati.
  const target = writable.find((l) => write && l.title === write.list_name) ?? writable[0];
  if (!target) return { ok: false, error: 'nema liste podsjetnika u koju se može pisati' };

  const id = await deps.createReminder(target.id, { title, due: new Date(due), alarms });
  if (!id) return { ok: false, error: 'podsjetnik nije upisan' };
  const iso = new Date(due).toISOString();
  return { ok: true, created: { title, start: iso, end: iso, allDay: false, calendar: target.title.slice(0, TEXT_MAX) } };
}
