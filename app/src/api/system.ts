// Stanje Maca (ekran Sistem i motor) i zauzeće priloga na serveru (ekran Arhiviranje). Samo čitanje.
export interface SystemDevice {
  name: string;
  model: string;
  cpu: string;
  ramGb: number;
}

export interface SystemStats {
  device: SystemDevice | null;
  cpuPercent: number;
  cpuModelGhz: number | null;
  cores: number;
  ramUsedBytes: number;
  ramTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  gpu: boolean;
}

export interface AttachmentUsage {
  documents: { count: number; bytes: number };
  images: { count: number; bytes: number };
}

async function getJson<T>(url: string, token: string, valid: (body: unknown) => body is T): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return valid(body) ? body : null;
  } catch {
    return null;
  }
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fetchSystemStats(serverUrl: string, token: string): Promise<SystemStats | null> {
  return getJson(`${serverUrl}/system/stats`, token, (b): b is SystemStats => {
    const o = b as Partial<SystemStats> | null;
    return !!o && isNumber(o.cpuPercent) && isNumber(o.ramUsedBytes) && isNumber(o.ramTotalBytes) && isNumber(o.diskTotalBytes);
  });
}

export function fetchAttachmentUsage(serverUrl: string, token: string): Promise<AttachmentUsage | null> {
  return getJson(`${serverUrl}/attachments/usage`, token, (b): b is AttachmentUsage => {
    const o = b as Partial<AttachmentUsage> | null;
    return !!o && !!o.documents && !!o.images && isNumber(o.documents.bytes) && isNumber(o.images.bytes);
  });
}

// Detalji uređaja za modal: macOS, vrijeme rada, Ollama i glas.
export interface SystemDetails {
  device: SystemDevice | null;
  osVersion: string | null;
  uptimeSeconds: number;
  cores: number;
  cpuGhz: number | null;
  ollamaVersion: string | null;
  modelsCount: number | null;
  voiceReady: boolean;
}

export function fetchSystemDetails(serverUrl: string, token: string): Promise<SystemDetails | null> {
  return getJson(`${serverUrl}/system/details`, token, (b): b is SystemDetails => {
    const o = b as Partial<SystemDetails> | null;
    return !!o && typeof o.voiceReady === 'boolean' && isNumber(o.uptimeSeconds);
  });
}
