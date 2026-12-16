// Postavke konektora Kalendar na serveru (samo postavke, nikad događaji). Zahtjevi idu na adresu servera uz sesiju.
import type { CalendarItem } from '@/calendar/groups';

export type CalendarMode = 'never' | 'ask' | 'always';

export interface CalendarSettings {
  read_mode: CalendarMode;
  write_mode: CalendarMode;
  delete_mode: CalendarMode;
  write_account: string | null;
  write_calendar: string | null;
}

export interface SelectionRow {
  account_name: string;
  calendar_name: string;
  enabled: boolean;
}

export interface CalendarServerState {
  settings: CalendarSettings;
  selection: SelectionRow[];
}

export class CalendarApiError extends Error {
  constructor(public readonly code: 'network' | 'timeout' | 'unauthorized' | 'invalid' | 'server') {
    super(code);
    this.name = 'CalendarApiError';
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new CalendarApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

export async function getCalendarState(serverUrl: string, token: string): Promise<CalendarServerState> {
  const res = await send(`${serverUrl}/calendar/settings`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as CalendarServerState;
}

export async function saveCalendarState(serverUrl: string, token: string, state: CalendarServerState): Promise<CalendarServerState> {
  const res = await send(`${serverUrl}/calendar/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...state.settings, selection: state.selection }),
  });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (res.status === 400) throw new CalendarApiError('invalid');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as CalendarServerState;
}

// Izbor kalendara: uključen ako je u izboru i enabled; kalendar bez reda je uključen po zadanom.
export function isSelected(selection: SelectionRow[], item: Pick<CalendarItem, 'title' | 'sourceName'>): boolean {
  const row = selection.find((r) => r.account_name === item.sourceName && r.calendar_name === item.title);
  return row ? row.enabled : true;
}
