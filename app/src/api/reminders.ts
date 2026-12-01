// Postavke konektora Podsjetnici na serveru (samo postavke, nikad podsjetnici). Zahtjevi idu na adresu servera uz sesiju.
import { CalendarApiError, type CalendarMode } from '@/api/calendar';

export interface RemindersSettings {
  read_mode: CalendarMode;
  write_mode: CalendarMode;
  write_list: string | null;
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

export async function getRemindersState(serverUrl: string, token: string): Promise<RemindersSettings> {
  const res = await send(`${serverUrl}/reminders/settings`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as RemindersSettings;
}

export async function saveRemindersState(serverUrl: string, token: string, settings: RemindersSettings): Promise<RemindersSettings> {
  const res = await send(`${serverUrl}/reminders/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (res.status === 400) throw new CalendarApiError('invalid');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as RemindersSettings;
}
