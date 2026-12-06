// Projekti na serveru: svaki projekat pripada jednom računu (user_id iz sesije). Naziv i upute su ograničeni.
// Brisanje projekta vraća njegove razgovore bez projekta (razgovori ostaju).
import type { DatabaseSync } from 'node:sqlite';

export const MAX_PROJECT_NAME_CHARS = 80;
export const MAX_PROJECT_INSTRUCTIONS_CHARS = 4000;

export interface ProjectRow {
  id: string;
  name: string;
  instructions: string;
  updated_at: number;
}

export class ProjectsStore {
  constructor(private readonly db: DatabaseSync) {}

  // Da li projekat postoji i pripada korisniku.
  owns(userId: number, projectId: string): boolean {
    const row = this.db.prepare('SELECT 1 AS ok FROM projects WHERE id = ? AND user_id = ?').get(projectId, userId);
    return row !== undefined;
  }

  list(userId: number): ProjectRow[] {
    return this.db
      .prepare('SELECT id, name, instructions, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
      .all(userId) as unknown as ProjectRow[];
  }

  // Upsert naziva i uputa. Vraća false ako je ID zauzet tuđim projektom.
  upsert(userId: number, projectId: string, name: string, instructions: string, now: number): boolean {
    const owner = this.db.prepare('SELECT user_id FROM projects WHERE id = ?').get(projectId) as { user_id: number } | undefined;
    if (owner && Number(owner.user_id) !== userId) return false;
    const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, MAX_PROJECT_NAME_CHARS);
    const cleanInstructions = instructions.trim().slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS);
    this.db
      .prepare(
        `INSERT INTO projects (id, user_id, name, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, instructions = excluded.instructions, updated_at = excluded.updated_at
         WHERE projects.user_id = excluded.user_id`
      )
      .run(projectId, userId, cleanName, cleanInstructions, now, now);
    return true;
  }

  // Brisanje projekta: razgovori ostaju bez projekta. Vraća false ako ne postoji ili je tuđ.
  remove(userId: number, projectId: string): boolean {
    if (!this.owns(userId, projectId)) return false;
    this.db.prepare('UPDATE conversations SET project_id = NULL WHERE project_id = ? AND user_id = ?').run(projectId, userId);
    this.db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(projectId, userId);
    return true;
  }
}
