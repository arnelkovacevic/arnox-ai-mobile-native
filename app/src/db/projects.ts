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
    'UPDATE projects SET name = ?, instructions = ?, updated_at = CAST((julianday(\'now\') - 2440587.5) * 86400000 AS INTEGER) WHERE id = ?',
    cleanProjectName(name),
    instructions.trim(),
    id
  );
}

// Brisanje projekta: razgovori ostaju (veza se skida), poruke se ne diraju.
export async function deleteProject(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('UPDATE conversations SET project_id = NULL WHERE project_id = ?', id);
  await db.runAsync('DELETE FROM projects WHERE id = ?', id);
}

export async function getProject(db: DbQuery, id: number): Promise<ProjectRow | null> {
  const rows = await db.getAllAsync<{ id: number; name: string; instructions: string; updated_at: number }>(
    'SELECT id, name, instructions, updated_at FROM projects WHERE id = ?',
    id
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, instructions: r.instructions, updatedAt: r.updated_at } : null;
}

// Projekti korisnika, najskoriji prvi.
export async function listProjects(db: DbQuery, owner: string): Promise<ProjectRow[]> {
  const rows = await db.getAllAsync<{ id: number; name: string; instructions: string; updated_at: number }>(
    'SELECT id, name, instructions, updated_at FROM projects WHERE owner_user_id = ? ORDER BY updated_at DESC, id DESC',
    owner
  );
  return rows.map((r) => ({ id: r.id, name: r.name, instructions: r.instructions, updatedAt: r.updated_at }));
}

// Veza razgovora i projekta (null: razgovor bez projekta).
export async function setConversationProject(db: DbQuery, conversationId: number, projectId: number | null): Promise<void> {
  await db.runAsync('UPDATE conversations SET project_id = ? WHERE id = ?', projectId, conversationId);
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
