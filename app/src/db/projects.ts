// Projekti (lokalno): naziv i upute, te razgovori vezani za projekat. Parametrizovani upiti.
import type { DbQuery } from '@/db/query-type';
import { likePattern, type ListedConversation } from '@/db/conversations';

export interface ProjectRow {
  id: number;
  name: string;
  instructions: string;
  updatedAt: number;
}

// Naziv projekta je obavezan (prazan naziv se odbija); skraćuje se na 80 znakova kao naslov razgovora.
export const MAX_PROJECT_NAME = 80;

export function cleanProjectName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_PROJECT_NAME);
}

export async function createProject(db: DbQuery, owner: string | null, name: string, instructions: string): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO projects (name, instructions, owner_user_id) VALUES (?, ?, ?)',
    cleanProjectName(name),
    instructions.trim(),
    owner
  );
  return res.lastInsertRowId;
}

export async function updateProject(db: DbQuery, id: number, name: string, instructions: string): Promise<void> {
  await db.runAsync(
    'UPDATE projects SET name = ?, instructions = ?, dirty = 1, updated_at = CAST((julianday(\'now\') - 2440587.5) * 86400000 AS INTEGER) WHERE id = ?',
    cleanProjectName(name),
    instructions.trim(),
    id
  );
}

// Brisanje projekta: razgovori ostaju (veza se skida). Red ostaje označen za brisanje na serveru.
export async function deleteProject(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('UPDATE conversations SET project_id = NULL, project_uuid = NULL WHERE project_id = ?', id);
  await db.runAsync('UPDATE projects SET deleted = 1, dirty = 1 WHERE id = ?', id);
}

export async function getProject(db: DbQuery, id: number): Promise<ProjectRow | null> {
  const rows = await db.getAllAsync<{ id: number; name: string; instructions: string; updated_at: number }>(
    'SELECT id, name, instructions, updated_at FROM projects WHERE id = ? AND deleted = 0',
    id
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, instructions: r.instructions, updatedAt: r.updated_at } : null;
}

// Projekti korisnika, najskoriji prvi.
export async function listProjects(db: DbQuery, owner: string): Promise<ProjectRow[]> {
  const rows = await db.getAllAsync<{ id: number; name: string; instructions: string; updated_at: number }>(
    'SELECT id, name, instructions, updated_at FROM projects WHERE owner_user_id = ? AND deleted = 0 ORDER BY updated_at DESC, id DESC',
    owner
  );
  return rows.map((r) => ({ id: r.id, name: r.name, instructions: r.instructions, updatedAt: r.updated_at }));
}

// Veza razgovora i projekta (null: razgovor bez projekta).
export async function setConversationProject(db: DbQuery, conversationId: number, projectId: number | null): Promise<void> {
  await db.runAsync('UPDATE conversations SET project_id = ?, project_dirty = 1 WHERE id = ?', projectId, conversationId);
}

// ---- Sinhronizacija sa serverom ----

export interface ProjectForSync {
  id: number;
  remoteId: string | null;
  name: string;
  instructions: string;
  deleted: boolean;
}

// Projekti čekaju slanje (nova ili izmijenjena imena, brisanje).
export async function projectsToPush(db: DbQuery): Promise<ProjectForSync[]> {
  const rows = await db.getAllAsync<{ id: number; remote_id: string | null; name: string; instructions: string; deleted: number }>(
    'SELECT id, remote_id, name, instructions, deleted FROM projects WHERE dirty = 1'
  );
  return rows.map((r) => ({ id: r.id, remoteId: r.remote_id, name: r.name, instructions: r.instructions, deleted: r.deleted === 1 }));
}

export async function markProjectSynced(db: DbQuery, id: number, remoteId: string): Promise<void> {
  await db.runAsync('UPDATE projects SET remote_id = ?, dirty = 0 WHERE id = ?', remoteId, id);
}

export async function removeProjectRow(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('DELETE FROM projects WHERE id = ?', id);
}

// Razgovori čija veza sa projektom čeka slanje: vraća UUID razgovora i UUID projekta (null ako nije u projektu).
export async function conversationProjectsToPush(db: DbQuery): Promise<{ conversationId: number; projectRemoteId: string | null; projectLocalId: number | null }[]> {
  const rows = await db.getAllAsync<{ id: number; project_id: number | null; remote_id: string | null; deleted: number | null }>(
    `SELECT c.id, c.project_id, p.remote_id, p.deleted
       FROM conversations c LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.project_dirty = 1`
  );
  return rows.map((r) => ({
    conversationId: r.id,
    projectRemoteId: r.deleted === 1 ? null : r.remote_id,
    projectLocalId: r.project_id,
  }));
}

export async function markConversationProjectSynced(db: DbQuery, conversationId: number, projectRemoteId: string | null): Promise<void> {
  await db.runAsync('UPDATE conversations SET project_dirty = 0, project_uuid = ? WHERE id = ?', projectRemoteId, conversationId);
}

// Projekat sa servera: dodaje ili osvježava lokalni red. Lokalna izmjena koja čeka slanje pobjeđuje.
export async function applyRemoteProject(db: DbQuery, owner: string, remoteId: string, name: string, instructions: string): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; dirty: number }>('SELECT id, dirty FROM projects WHERE remote_id = ?', remoteId);
  if (rows[0]) {
    if (rows[0].dirty === 1) return;
    await db.runAsync('UPDATE projects SET name = ?, instructions = ? WHERE id = ?', name, instructions, rows[0].id);
    return;
  }
  await db.runAsync(
    'INSERT INTO projects (name, instructions, owner_user_id, remote_id, dirty) VALUES (?, ?, ?, ?, 0)',
    name,
    instructions,
    owner,
    remoteId
  );
}

// Lokalni projekti koji su već sinhronizovani, a više nisu na serveru: brišu se lokalno.
export async function removeMissingRemoteProjects(db: DbQuery, owner: string, remoteIds: string[]): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; remote_id: string }>(
    'SELECT id, remote_id FROM projects WHERE owner_user_id = ? AND remote_id IS NOT NULL AND dirty = 0',
    owner
  );
  const keep = new Set(remoteIds);
  for (const r of rows) {
    if (keep.has(r.remote_id)) continue;
    await db.runAsync('UPDATE conversations SET project_id = NULL, project_uuid = NULL WHERE project_id = ?', r.id);
    await db.runAsync('DELETE FROM projects WHERE id = ?', r.id);
  }
}

// Veza razgovora sa projektom sa servera (bez lokalne izmjene koja čeka slanje).
export async function setConversationProjectFromRemote(db: DbQuery, conversationUuid: string, projectRemoteId: string | null): Promise<void> {
  await db.runAsync(
    'UPDATE conversations SET project_uuid = ?, project_id = (SELECT id FROM projects WHERE remote_id = ? AND deleted = 0) WHERE uuid = ? AND project_dirty = 0',
    projectRemoteId,
    projectRemoteId,
    conversationUuid
  );
}

// Lokalni ID projekta po UUID-u sa servera (ili null).
export async function localProjectIdByRemote(db: DbQuery, remoteId: string | null): Promise<number | null> {
  if (!remoteId) return null;
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM projects WHERE remote_id = ? AND deleted = 0', remoteId);
  return rows[0]?.id ?? null;
}

export async function getConversationProjectId(db: DbQuery, conversationId: number): Promise<number | null> {
  const rows = await db.getAllAsync<{ project_id: number | null }>('SELECT project_id FROM conversations WHERE id = ?', conversationId);
  return rows[0]?.project_id ?? null;
}

// Razgovori jednog projekta, isti redoslijed kao glavna lista (prikvačeni prvo, zatim najnovije).
export async function listProjectConversations(db: DbQuery, owner: string, projectId: number): Promise<ListedConversation[]> {
  const rows = await db.getAllAsync<{ id: number; title: string; pinned: number; updated_at: number }>(
    `SELECT c.id, c.title, c.pinned, c.updated_at
       FROM conversations c
      WHERE c.owner_user_id = ? AND c.project_id = ?
      ORDER BY c.pinned DESC, c.updated_at DESC, c.id DESC`,
    owner,
    projectId
  );
  return rows.map((r) => ({ id: r.id, title: r.title, pinned: r.pinned === 1, updatedAt: r.updated_at }));
}

// Pretraga razgovora unutar jednog projekta: po naslovu ili sadržaju poruka (kao glavna pretraga).
export async function searchProjectConversations(db: DbQuery, owner: string, projectId: number, query: string): Promise<ListedConversation[]> {
  const q = query.trim();
  const pattern = likePattern(q);
  const rows = await db.getAllAsync<{ id: number; title: string; pinned: number; updated_at: number }>(
    `SELECT c.id, c.title, c.pinned, c.updated_at
       FROM conversations c
      WHERE c.owner_user_id = ? AND c.project_id = ?
        AND (c.title LIKE ? ESCAPE '\\'
         OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content LIKE ? ESCAPE '\\'))
      ORDER BY c.pinned DESC, c.updated_at DESC, c.id DESC`,
    owner,
    projectId,
    pattern,
    pattern
  );
  return rows.map((r) => ({ id: r.id, title: r.title, pinned: r.pinned === 1, updatedAt: r.updated_at }));
}
