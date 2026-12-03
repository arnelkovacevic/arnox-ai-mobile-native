// Postavke konektora Pozicija na serveru (samo dozvola za čitanje, nikad koordinate). Zahtjevi idu na adresu servera uz sesiju.
import { CalendarApiError, type CalendarMode } from '@/api/calendar';

export interface LocationSettings {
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

export async function getLocationState(serverUrl: string, token: string): Promise<LocationSettings> {
  const res = await send(`${serverUrl}/location/settings`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as LocationSettings;
}

export async function saveLocationState(serverUrl: string, token: string, settings: LocationSettings): Promise<LocationSettings> {
  const res = await send(`${serverUrl}/location/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (res.status === 400) throw new CalendarApiError('invalid');
  if (!res.ok) throw new CalendarApiError('server');
  return (await res.json()) as LocationSettings;
}
