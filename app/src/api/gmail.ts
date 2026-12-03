// Gmail veza i dozvole po alatu na serveru. Zahtjevi idu na adresu servera uz sesiju. Nikad se ne šalju tajne.
import { CalendarApiError } from '@/api/calendar';

export interface GmailStatus {
  connected: boolean;
  email?: string;
  connectedAt?: number;
}

export type GmailToolMode = 'blocked' | 'ask' | 'always';

export interface GmailToolRow {
  name: string;
  mode: GmailToolMode;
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

function check(res: Response): void {
  if (res.status === 401) throw new CalendarApiError('unauthorized');
  if (res.status === 400) throw new CalendarApiError('invalid');
  if (!res.ok) throw new CalendarApiError('server');
}

export async function getGmailStatus(serverUrl: string, token: string): Promise<GmailStatus> {
  const res = await send(`${serverUrl}/api/gmail/status`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  check(res);
  return (await res.json()) as GmailStatus;
}

export async function disconnectGmail(serverUrl: string, token: string): Promise<{ connected: false; revoked: boolean }> {
  const res = await send(`${serverUrl}/api/gmail/disconnect`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  check(res);
  return (await res.json()) as { connected: false; revoked: boolean };
}

export async function getGmailTools(serverUrl: string, token: string): Promise<GmailToolRow[]> {
  const res = await send(`${serverUrl}/api/gmail/tools`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  check(res);
  return ((await res.json()) as { tools: GmailToolRow[] }).tools;
}

export async function setGmailToolMode(serverUrl: string, token: string, name: string, mode: GmailToolMode): Promise<GmailToolRow> {
  const res = await send(`${serverUrl}/api/gmail/tools/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  check(res);
  return (await res.json()) as GmailToolRow;
}
