// Postavke konektora Kontakti na serveru (samo dozvola za čitanje, nikad kontakti). Zahtjevi idu na adresu servera uz sesiju.
import { CalendarApiError, type CalendarMode } from '@/api/calendar';

export interface ContactsSettings {
  read_mode: CalendarMode;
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

export async function getContactsState(serverUrl: string, token: string): Promise<ContactsSettings> {
  const res = await send(`${serverUrl}/contacts/settings`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as ContactsSettings;
}

export async function saveContactsState(serverUrl: string, token: string, settings: ContactsSettings): Promise<ContactsSettings> {
  const res = await send(`${serverUrl}/contacts/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (res.status === 400) throw new CalendarApiError('invalid');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as ContactsSettings;
}
