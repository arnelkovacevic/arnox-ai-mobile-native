// Projekti na serveru: lista, izmjena naziva i uputa, brisanje. Projekat je vezan za račun.
import { normalizeServerUrl } from '@/storage/backend';

export interface RemoteProject {
  id: string;
  name: string;
  instructions: string;
  updatedAt: number;
}

const TIMEOUT_MS = 10000;

export class ProjectsApiError extends Error {
  constructor(public readonly code: 'unauthorized' | 'network' | 'bad-url' | 'unexpected') {
    super(code);
    this.name = 'ProjectsApiError';
  }
}

function baseOf(rawUrl: string): string {
  const base = normalizeServerUrl(rawUrl);
  if (!base) throw new ProjectsApiError('bad-url');
  return base;
}

async function call(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new ProjectsApiError('network');
  } finally {
    clearTimeout(timer);
  }
}

export async function getRemoteProjects(rawUrl: string, token: string): Promise<RemoteProject[]> {
  const res = await call(`${baseOf(rawUrl)}/projects`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 401) throw new ProjectsApiError('unauthorized');
  if (!res.ok) throw new ProjectsApiError('unexpected');
  const body = (await res.json()) as { projects?: unknown };
  if (!Array.isArray(body.projects)) throw new ProjectsApiError('unexpected');
  return body.projects as RemoteProject[];
}

export async function putRemoteProject(rawUrl: string, token: string, remoteId: string, name: string, instructions: string): Promise<void> {
  const res = await call(`${baseOf(rawUrl)}/projects/${remoteId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, instructions }),
  });
  if (res.status === 401) throw new ProjectsApiError('unauthorized');
  if (!res.ok) throw new ProjectsApiError('unexpected');
}

// Brisanje na serveru: 404 znači da već ne postoji, pa je to uspjeh.
export async function deleteRemoteProject(rawUrl: string, token: string, remoteId: string): Promise<void> {
  const res = await call(`${baseOf(rawUrl)}/projects/${remoteId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new ProjectsApiError('unauthorized');
  if (!res.ok && res.status !== 404) throw new ProjectsApiError('unexpected');
}
