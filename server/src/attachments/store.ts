// Baza priloga na serveru (ugrađeni SQLite, node:sqlite). Tekst i dijelovi su samo u bazi.
// Svaki prilog pripada korisniku (owner_user_id); sve čitanje i pretraga filtriraju po vlasniku.
// Pretraga je FTS5 po riječima (bez vektora). Migracije se prate kroz PRAGMA user_version.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Chunk } from './chunk.js';

interface Migration {
  version: number;
  sql: string;
  // Rebuild tabele sa vezama: foreign_keys se mora isključiti van transakcije.
  fkOff?: boolean;
}

const MIGRATIONS: Migration[] = [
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
  {
    // XLSX, vlasnik priloga, sažetak za alat describe_attachment i jedinice (stranice, redovi) za read_rows/read_pages.
    // Stari prilozi nemaju vlasnika (NULL), pa ih niko ne vidi dok se ne dodijele.
    version: 2,
    fkOff: true,
    sql: `
CREATE TABLE attachments_v2 (
  id INTEGER PRIMARY KEY NOT NULL,
  owner_user_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv', 'xlsx')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER) * 1000)
);
INSERT INTO attachments_v2 (id, owner_user_id, kind, name, size, units, created_at)
  SELECT id, NULL, kind, name, size, units, created_at FROM attachments;
DROP TABLE attachments;
ALTER TABLE attachments_v2 RENAME TO attachments;
CREATE INDEX idx_attachments_owner ON attachments (owner_user_id);
CREATE TABLE attachment_units (
  attachment_id INTEGER NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
  sheet TEXT NOT NULL,
  n INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (attachment_id, sheet, n)
);
`,
  },
  {
    // Slike: 'image' u CHECK-u (SQLite ne mijenja CHECK, pa se tabela pravi ponovo, kao u verziji 2)
    // i tabela sa bajtovima slike (briše se kaskadno sa prilogom).
    // Vraćanje (ručno, ako treba): DROP TABLE attachment_images; i PRAGMA user_version = 2 (CHECK ostaje).
    version: 3,
    fkOff: true,
    sql: `
CREATE TABLE attachments_v3 (
  id INTEGER PRIMARY KEY NOT NULL,
  owner_user_id INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv', 'xlsx', 'image')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER) * 1000)
);
INSERT INTO attachments_v3 (id, owner_user_id, kind, name, size, units, summary_json, created_at)
  SELECT id, owner_user_id, kind, name, size, units, summary_json, created_at FROM attachments;
DROP TABLE attachments;
ALTER TABLE attachments_v3 RENAME TO attachments;
CREATE INDEX idx_attachments_owner ON attachments (owner_user_id);
CREATE TABLE attachment_images (
  attachment_id INTEGER PRIMARY KEY NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png')),
  data BLOB NOT NULL
);
`,
  },
  {
    // Napravljene slike (galerija): koji model i po kojem opisu. Briše se kaskadno sa prilogom.
    // Vraćanje (ručno, ako treba): DROP TABLE generated_images; i PRAGMA user_version = 3.
    version: 4,
    sql: `
CREATE TABLE generated_images (
  attachment_id INTEGER PRIMARY KEY NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  prompt TEXT NOT NULL
);
`,
  },
];

export interface AttachmentMeta {
  ownerId: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'image';
  name: string;
  size: number;
  units: number; // broj stranica (PDF), redova (CSV) ili ukupno redova (XLSX)
  summary: unknown; // kratak sažetak za describe_attachment (bez punog teksta)
}

// Jedinica priloga: stranica (PDF, sheet je prazan), red CSV-a (sheet prazan) ili red lista (XLSX).
export interface UnitRow {
  sheet: string;
  n: number;
  text: string;
}

export interface SearchHit {
  attachmentId: number;
  attachmentName: string;
  locator: string;
  text: string;
}

export interface AttachmentInfo {
  id: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'image';
  name: string;
  size: number;
  units: number;
  summary: unknown;
}

export interface GeneratedImage {
  id: number;
  name: string;
  size: number;
  model: string;
  prompt: string;
  createdAt: number;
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
      if (m.fkOff) this.db.exec('PRAGMA foreign_keys = OFF;');
      this.db.exec('BEGIN;');
      try {
        this.db.exec(m.sql);
        this.db.exec(`PRAGMA user_version = ${m.version};`);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      } finally {
        if (m.fkOff) this.db.exec('PRAGMA foreign_keys = ON;');
      }
    }
  }

  insert(meta: AttachmentMeta, chunks: Chunk[], units: UnitRow[]): number {
    this.db.exec('BEGIN;');
    try {
      const res = this.db
        .prepare('INSERT INTO attachments (owner_user_id, kind, name, size, units, summary_json) VALUES (?, ?, ?, ?, ?, ?)')
        .run(meta.ownerId, meta.kind, meta.name, meta.size, meta.units, JSON.stringify(meta.summary));
      const id = Number(res.lastInsertRowid);
      const insChunk = this.db.prepare('INSERT INTO attachment_chunks (attachment_id, seq, locator, text) VALUES (?, ?, ?, ?)');
      const insFts = this.db.prepare('INSERT INTO attachment_fts (text, chunk_id) VALUES (?, ?)');
      chunks.forEach((c, seq) => {
        const r = insChunk.run(id, seq, c.locator, c.text);
        insFts.run(c.text, Number(r.lastInsertRowid));
      });
      const insUnit = this.db.prepare('INSERT INTO attachment_units (attachment_id, sheet, n, text) VALUES (?, ?, ?, ?)');
      for (const u of units) insUnit.run(id, u.sheet, u.n, u.text);
      this.db.exec('COMMIT;');
      return id;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Slika kao prilog: jedan zapis u attachments (bez tekstualnih dijelova) i bajtovi u attachment_images. Atomično.
  // Koliko priloga i bajtova ima korisnik: dokumenti (pdf, csv, xlsx) i slike, za ekran Arhiviranje.
  usageFor(ownerId: number): { documents: { count: number; bytes: number }; images: { count: number; bytes: number } } {
    const rows = this.db
      .prepare('SELECT kind, COUNT(*) AS c, COALESCE(SUM(size), 0) AS s FROM attachments WHERE owner_user_id = ? GROUP BY kind')
      .all(ownerId) as { kind: string; c: number; s: number }[];
    const out = { documents: { count: 0, bytes: 0 }, images: { count: 0, bytes: 0 } };
    for (const r of rows) {
      const bucket = r.kind === 'image' ? out.images : out.documents;
      bucket.count += Number(r.c);
      bucket.bytes += Number(r.s);
    }
    return out;
  }

  insertImage(ownerId: number, mime: string, data: Buffer, name: string): number {
    this.db.exec('BEGIN;');
    try {
      const res = this.db
        .prepare('INSERT INTO attachments (owner_user_id, kind, name, size, units, summary_json) VALUES (?, ?, ?, ?, ?, ?)')
        .run(ownerId, 'image', name, data.length, 1, JSON.stringify({ mime }));
      const id = Number(res.lastInsertRowid);
      this.db.prepare('INSERT INTO attachment_images (attachment_id, mime, data) VALUES (?, ?, ?)').run(id, mime, data);
      this.db.exec('COMMIT;');
      return id;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  markGenerated(id: number, model: string, prompt: string): void {
    this.db.prepare('INSERT INTO generated_images (attachment_id, model, prompt) VALUES (?, ?, ?)').run(id, model, prompt);
  }

  // Napravljene slike korisnika, najnovije prve.
  listGenerated(ownerId: number, limit = 200): GeneratedImage[] {
    return this.db
      .prepare(
        `SELECT a.id AS id, a.name AS name, a.size AS size, g.model AS model, g.prompt AS prompt, a.created_at AS createdAt
           FROM generated_images g JOIN attachments a ON a.id = g.attachment_id
          WHERE a.owner_user_id = ? ORDER BY a.id DESC LIMIT ?`
      )
      .all(ownerId, limit) as unknown as GeneratedImage[];
  }

  // Bajtovi slike, samo za vlasnika (tuđa ili nepostojeća slika daje null).
  imageData(ownerId: number, id: number): { mime: string; data: Buffer } | null {
    const row = this.db
      .prepare(
        `SELECT i.mime AS mime, i.data AS data FROM attachment_images i
           JOIN attachments a ON a.id = i.attachment_id
          WHERE i.attachment_id = ? AND a.owner_user_id = ? AND a.kind = 'image'`
      )
      .get(id, ownerId) as { mime: string; data: Buffer } | undefined;
    return row ? { mime: row.mime, data: Buffer.from(row.data) } : null;
  }

  // Id-jevi iz skupa koji pripadaju korisniku (tuđi i nepostojeći se ne vraćaju).
  ownedAmong(ownerId: number, ids: number[]): number[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT id FROM attachments WHERE owner_user_id = ? AND id IN (${placeholders})`)
      .all(ownerId, ...ids) as { id: number }[];
    return rows.map((r) => Number(r.id));
  }

  // Prilog samo ako pripada korisniku. Tuđi i nepostojeći daju isto: null.
  describe(ownerId: number, id: number): AttachmentInfo | null {
    const row = this.db
      .prepare('SELECT id, kind, name, size, units, summary_json AS summary FROM attachments WHERE id = ? AND owner_user_id = ?')
      .get(id, ownerId) as { id: number; kind: 'pdf' | 'csv' | 'xlsx'; name: string; size: number; units: number; summary: string } | undefined;
    if (!row) return null;
    return { id: row.id, kind: row.kind, name: row.name, size: row.size, units: row.units, summary: JSON.parse(row.summary) as unknown };
  }

  // Jedinice u rasponu (od..do), za jedan list (XLSX) ili prazan naziv (PDF i CSV). Najviše `limit` redova.
  readUnits(ownerId: number, id: number, sheet: string, from: number, to: number, limit: number): { n: number; text: string }[] {
    return this.db
      .prepare(
        `SELECT u.n AS n, u.text AS text FROM attachment_units u
           JOIN attachments a ON a.id = u.attachment_id
          WHERE u.attachment_id = ? AND a.owner_user_id = ? AND u.sheet = ? AND u.n BETWEEN ? AND ?
          ORDER BY u.n ASC LIMIT ?`
      )
      .all(id, ownerId, sheet, from, to, limit) as unknown as { n: number; text: string }[];
  }

  // Briše prilog korisnika i njegov tekst iz baze (bez fajla na disku: tekst je samo u bazi).
  deleteOwned(ownerId: number, id: number): boolean {
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare('DELETE FROM attachment_fts WHERE chunk_id IN (SELECT c.id FROM attachment_chunks c JOIN attachments a ON a.id = c.attachment_id WHERE c.attachment_id = ? AND a.owner_user_id = ?)')
        .run(id, ownerId);
      const res = this.db.prepare('DELETE FROM attachments WHERE id = ? AND owner_user_id = ?').run(id, ownerId);
      this.db.exec('COMMIT;');
      return Number(res.changes) > 0;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Pretraga po riječima kroz zadane priloge korisnika. Riječi su samo slova i brojevi (nema FTS sintakse od korisnika).
  search(ownerId: number, attachmentIds: number[], query: string, topK: number): SearchHit[] {
    if (attachmentIds.length === 0) return [];
    const terms = (query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 12);
    if (terms.length === 0) return [];
    const match = terms.map((t) => `"${t}"*`).join(' OR ');
    const placeholders = attachmentIds.map(() => '?').join(',');
    return this.db
      .prepare(
        `SELECT c.attachment_id AS attachmentId, a.name AS attachmentName, c.locator AS locator, c.text AS text
           FROM attachment_fts f
           JOIN attachment_chunks c ON c.id = f.chunk_id
           JOIN attachments a ON a.id = c.attachment_id
          WHERE attachment_fts MATCH ? AND a.owner_user_id = ? AND c.attachment_id IN (${placeholders})
          ORDER BY bm25(attachment_fts)
          LIMIT ?`
      )
      .all(match, ownerId, ...attachmentIds, topK) as unknown as SearchHit[];
  }

  // Broj priloga vlasnika (za prikaz prije i poslije brisanja računa).
  countForOwner(ownerId: number): number {
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM attachments WHERE owner_user_id = ?').get(ownerId) as { c: number };
    return Number(row.c);
  }

  // Briše sve priloge korisnika (tekst, dijelovi i jedinice), u jednoj transakciji. Vraća broj priloga.
  deleteAllForOwner(ownerId: number): number {
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare('DELETE FROM attachment_fts WHERE chunk_id IN (SELECT c.id FROM attachment_chunks c JOIN attachments a ON a.id = c.attachment_id WHERE a.owner_user_id = ?)')
        .run(ownerId);
      const res = this.db.prepare('DELETE FROM attachments WHERE owner_user_id = ?').run(ownerId);
      this.db.exec('COMMIT;');
      return Number(res.changes);
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}
