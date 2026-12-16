// Postavke alata na serveru (Postavke → Alati): samo postavke, nikad sadržaj razgovora.
// Pristup web pretrazi: nikad / pitaj svaki put / uvijek (kao kod kalendara).
export type WebAccess = 'never' | 'ask' | 'always';
// Način korištenja weba: auto = model odlučuje kad treba, always = za aktuelne podatke uvijek ide na web.
export type WebUse = 'auto' | 'always';

export interface ToolSettings {
  web_access: WebAccess;
  web_use: WebUse;
  now_enabled: boolean;
  calc_enabled: boolean;
  attachments_enabled: boolean;
}

// Potrošnja Brave pretrage na serveru (brojač poziva ovog mjeseca). Samo brojevi.
export interface WebUsage {
  month: string;
  searches: number;
  free: number;
  // Datum početka brojanja (GGGG-MM-DD).
  since: string;
}

export class ToolsApiError extends Error {
  constructor(public readonly code: 'network' | 'timeout' | 'unauthorized' | 'invalid' | 'server') {
    super(code);
    this.name = 'ToolsApiError';
  }
}

async function send(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new ToolsApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

export async function getToolSettings(serverUrl: string, token: string): Promise<ToolSettings> {
  const res = await send(`${serverUrl}/tools/settings`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new ToolsApiError('unauthorized');
  if (!res.ok) throw new ToolsApiError('server');
  return (await res.json()) as ToolSettings;
}

export async function getWebUsage(serverUrl: string, token: string): Promise<WebUsage> {
  const res = await send(`${serverUrl}/tools/web-usage`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new ToolsApiError('unauthorized');
  if (!res.ok) throw new ToolsApiError('server');
  return (await res.json()) as WebUsage;
}

export async function saveToolSettings(serverUrl: string, token: string, settings: ToolSettings): Promise<ToolSettings> {
  const res = await send(`${serverUrl}/tools/settings`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (res.status === 401) throw new ToolsApiError('unauthorized');
  if (res.status === 400) throw new ToolsApiError('invalid');
  if (!res.ok) throw new ToolsApiError('server');
  return (await res.json()) as ToolSettings;
}
