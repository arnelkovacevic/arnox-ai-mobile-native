// Baza priloga na serveru (ugrađeni SQLite, node:sqlite). Tekst i dijelovi su samo u bazi.
// Pretraga je FTS5 po riječima (bez vektora). Migracije se prate kroz PRAGMA user_version.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Chunk } from './chunk.js';

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
CREATE TABLE attachments (
  id INTEGER PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER) * 1000)
);
CREATE TABLE attachment_chunks (
  id INTEGER PRIMARY KEY NOT NULL,
  attachment_id INTEGER NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  locator TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX idx_attachment_chunks_att ON attachment_chunks (attachment_id);
CREATE VIRTUAL TABLE attachment_fts USING fts5(text, chunk_id UNINDEXED);
`,
  },
];

export interface AttachmentMeta {
  kind: 'pdf' | 'csv';
  name: string;
  size: number;
  units: number; // broj stranica (PDF) ili redova (CSV)
}

export interface SearchHit {
  attachmentId: number;
  attachmentName: string;
  locator: string;
  text: string;
}

export class AttachmentStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    const current = Number((this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    for (const m of MIGRATIONS) {
      if (m.version <= current) continue;
      this.db.exec('BEGIN;');
      try {
        this.db.exec(m.sql);
        this.db.exec(`PRAGMA user_version = ${m.version};`);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  insert(meta: AttachmentMeta, chunks: Chunk[]): number {
    this.db.exec('BEGIN;');
    try {
      const res = this.db
        .prepare('INSERT INTO attachments (kind, name, size, units) VALUES (?, ?, ?, ?)')
        .run(meta.kind, meta.name, meta.size, meta.units);
      const id = Number(res.lastInsertRowid);
      const insChunk = this.db.prepare('INSERT INTO attachment_chunks (attachment_id, seq, locator, text) VALUES (?, ?, ?, ?)');
      const insFts = this.db.prepare('INSERT INTO attachment_fts (text, chunk_id) VALUES (?, ?)');
      chunks.forEach((c, seq) => {
        const r = insChunk.run(id, seq, c.locator, c.text);
        insFts.run(c.text, Number(r.lastInsertRowid));
      });
      this.db.exec('COMMIT;');
      return id;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  exists(id: number): boolean {
    return this.db.prepare('SELECT 1 FROM attachments WHERE id = ?').get(id) !== undefined;
  }

  // Briše prilog i njegov tekst iz baze (bez fajla na disku: tekst je samo u bazi).
  delete(id: number): boolean {
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare('DELETE FROM attachment_fts WHERE chunk_id IN (SELECT id FROM attachment_chunks WHERE attachment_id = ?)')
        .run(id);
      const res = this.db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
      this.db.exec('COMMIT;');
      return Number(res.changes) > 0;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Pretraga po riječima kroz zadane priloge. Riječi su samo slova i brojevi (nema FTS sintakse od korisnika).
  search(attachmentIds: number[], query: string, topK: number): SearchHit[] {
    if (attachmentIds.length === 0) return [];
    const terms = (query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 12);
    if (terms.length === 0) return [];
    const match = terms.map((t) => `"${t}"*`).join(' OR ');
    const placeholders = attachmentIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT c.attachment_id AS attachmentId, a.name AS attachmentName, c.locator AS locator, c.text AS text
           FROM attachment_fts f
           JOIN attachment_chunks c ON c.id = f.chunk_id
           JOIN attachments a ON a.id = c.attachment_id
          WHERE attachment_fts MATCH ? AND c.attachment_id IN (${placeholders})
          ORDER BY bm25(attachment_fts)
          LIMIT ?`
      )
      .all(match, ...attachmentIds, topK) as unknown as SearchHit[];
    return rows;
  }

  close(): void {
    this.db.close();
  }
}
