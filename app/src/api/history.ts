// Razgovori na serveru: izmjena (PUT, idempotentno) i brisanje (DELETE). Zahtjevi idu samo na adresu servera.
import { normalizeServerUrl } from '@/storage/backend';

// not_found: server kaže da razgovor ne postoji ili nije tuđi/vlastiti. Stavka se briše iz reda, ne ponavlja se.
export type HistoryErrorCode = 'bad-url' | 'network' | 'timeout' | 'unauthorized' | 'server' | 'not_found';

export class HistoryApiError extends Error {
  constructor(public readonly code: HistoryErrorCode) {
    super(code);
    this.name = 'HistoryApiError';
  }
}

export interface RemoteConversationPatch {
  title?: string;
  model?: string;
  pinned?: boolean;
  // UUID projekta na serveru, ili null (razgovor bez projekta).
  projectId?: string | null;
}

const TIMEOUT_MS = 10000;

function baseOf(rawUrl: string): string {
  const base = normalizeServerUrl(rawUrl);
  if (!base) throw new HistoryApiError('bad-url');
  return base;
}

async function call(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new HistoryApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

// Izmjena naslova, modela ili prikvačivanja. Šalje se samo ono što se promijenilo.
export async function putConversation(rawUrl: string, token: string, uuid: string, patch: RemoteConversationPatch): Promise<void> {
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.model !== undefined) body.model = patch.model;
  if (patch.pinned !== undefined) body.pinned = patch.pinned;
  if (patch.projectId !== undefined) body.project_id = patch.projectId;
  const res = await call(`${baseOf(rawUrl)}/conversations/${uuid}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  if (res.status === 404) throw new HistoryApiError('not_found');
  if (!res.ok) throw new HistoryApiError('server');
}

// Brisanje na serveru. 404 znači da na serveru već ne postoji: to je uspjeh.
export async function deleteConversationRemote(rawUrl: string, token: string, uuid: string): Promise<void> {
  const res = await call(`${baseOf(rawUrl)}/conversations/${uuid}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404 || res.ok) return;
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  throw new HistoryApiError('server');
}

// Promjene na serveru od kursora "since" (ms). "next" je kursor sljedeće stranice (null = kraj).
export interface RemoteChange {
  id: string;
  title: string | null;
  model: string | null;
  pinned: number;
  project_id: string | null;
  updated_at: number;
}

export interface ChangesPage {
  upserted: RemoteChange[];
  deleted: string[];
  next: number | null;
}

export async function getChanges(rawUrl: string, token: string, since: number): Promise<ChangesPage> {
  const res = await call(`${baseOf(rawUrl)}/conversations/changes?since=${since}&limit=100`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  if (!res.ok) throw new HistoryApiError('server');
  return (await res.json()) as ChangesPage;
}

export interface RemoteAttachment {
  id: number;
  name: string;
  kind: 'pdf' | 'csv' | 'xlsx';
  size: number;
  status: string;
}

export interface RemoteMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: string;
  created_at: number;
  meta: Record<string, unknown> | null;
  // Prilozi uz poruku (samo meta podaci, bez teksta).
  attachments?: RemoteAttachment[];
}

// Poruke razgovora sa servera (najviše 200, po vremenu).
// Posljednji posao razgovora na serveru (odgovor koji radi ili je završen). Null ako nema posla.
export interface ConversationJob {
  id: string;
  status: string;
  message_id: string | null;
  updated_at: number;
}

export async function getConversationJob(rawUrl: string, token: string, uuid: string): Promise<ConversationJob | null> {
  const res = await call(`${baseOf(rawUrl)}/conversations/${uuid}/job`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 404) return null;
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  if (!res.ok) throw new HistoryApiError('server');
  const body = (await res.json()) as { job?: ConversationJob | null };
  return body.job ?? null;
}

export async function getRemoteMessages(rawUrl: string, token: string, uuid: string): Promise<RemoteMessage[]> {
  const res = await call(`${baseOf(rawUrl)}/conversations/${uuid}/messages?limit=200`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 404) return [];
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  if (!res.ok) throw new HistoryApiError('server');
  const body = (await res.json()) as { messages?: RemoteMessage[] };
  return body.messages ?? [];
}

// Batch upsert poruka (idempotentno). 409 = razgovor ne postoji na serveru.
export async function postMessages(
  rawUrl: string,
  token: string,
  uuid: string,
  messages: { id: string; role: string; content: string; status: string; model: string | null; meta: object | null; created_at: number; attachment_ids?: number[] }[]
): Promise<void> {
  const res = await call(`${baseOf(rawUrl)}/conversations/${uuid}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  if (res.status === 404) throw new HistoryApiError('not_found');
  if (!res.ok) throw new HistoryApiError('server');
}

// Izmjena poruke: prepisuje tekst i (ako truncateAfter) briše poruke poslije nje.
// 404 = poruka nije na serveru (nema šta da se izmijeni): uspjeh.
export async function putMessageEdit(
  rawUrl: string,
  token: string,
  conversationUuid: string,
  messageUuid: string,
  content: string,
  truncateAfter: boolean,
  updatedAt: number
): Promise<void> {
  const res = await call(`${baseOf(rawUrl)}/conversations/${conversationUuid}/messages/${messageUuid}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, truncate_after: truncateAfter, updated_at: updatedAt }),
  });
  if (res.status === 404 || res.ok) return;
  if (res.status === 401) throw new HistoryApiError('unauthorized');
  throw new HistoryApiError('server');
}
