// Baza priloga: vlasništvo (korisnik vidi samo svoje), pretraga, čitanje jedinica, brisanje i migracija sa v1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AttachmentStore, type AttachmentMeta, type UnitRow } from './store.js';
import type { Chunk } from './chunk.js';

const META = { kind: 'pdf', name: 'A.pdf', size: 1, units: 1, summary: {} } as const;

function ins(s: AttachmentStore, ownerId: number, chunks: Chunk[], units: UnitRow[] = [], meta: Partial<AttachmentMeta> = {}): number {
  return s.insert({ ...META, ownerId, ...meta } as AttachmentMeta, chunks, units);
}

test('pretraga po riječima vraća dio sa oznakom, samo iz zadanih priloga vlasnika', () => {
  const s = new AttachmentStore(':memory:');
  const a = ins(s, 1, [{ locator: 'str. 1', text: 'Budžet za kvartal: prihodi 12500 KM.' }]);
  const b = ins(s, 1, [{ locator: 'red 2', text: 'red 2: grad: Mostar' }], [], { kind: 'csv', name: 'B.csv' });
  assert.equal(s.search(1, [a], 'prihodi', 5)[0].locator, 'str. 1');
  assert.equal(s.search(1, [a], 'Mostar', 5).length, 0);
  assert.equal(s.search(1, [b], 'Mostar', 5)[0].locator, 'red 2');
  s.close();
});

test('vlasništvo: drugi korisnik ne vidi prilog u pretrazi, opisu ni čitanju', () => {
  const s = new AttachmentStore(':memory:');
  const a = ins(s, 1, [{ locator: 'str. 1', text: 'tajna rijec' }], [{ sheet: '', n: 1, text: 'tajna rijec' }]);
  assert.equal(s.search(2, [a], 'tajna', 5).length, 0);
  assert.equal(s.describe(2, a), null);
  assert.deepEqual(s.readUnits(2, a, '', 1, 10, 10), []);
  assert.notEqual(s.describe(1, a), null);
  s.close();
});

test('brisanje tuđeg priloga ne uspijeva, a vlastiti se briše sa tekstom', () => {
  const s = new AttachmentStore(':memory:');
  const a = ins(s, 1, [{ locator: 'str. 1', text: 'tajna rijec' }]);
  assert.equal(s.deleteOwned(2, a), false);
  assert.equal(s.search(1, [a], 'tajna', 5).length, 1);
  assert.equal(s.deleteOwned(1, a), true);
  assert.equal(s.search(1, [a], 'tajna', 5).length, 0);
  assert.equal(s.deleteOwned(1, a), false);
  s.close();
});

test('describe vraća sažetak, a readUnits poštuje raspon i sheet', () => {
  const s = new AttachmentStore(':memory:');
  const x = ins(
    s,
    1,
    [{ locator: 'Plan: red 1', text: 'x' }],
    [
      { sheet: 'Plan', n: 1, text: 'ime | grad' },
      { sheet: 'Plan', n: 2, text: 'Ana | Mostar' },
      { sheet: 'Plan', n: 3, text: 'Ivo | Tuzla' },
      { sheet: 'Budzet', n: 1, text: 'stavka | iznos' },
    ],
    { kind: 'xlsx', name: 'X.xlsx', units: 4, summary: { sheets: [{ name: 'Plan', rows: 3 }] } }
  );
  const info = s.describe(1, x);
  assert.equal(info?.kind, 'xlsx');
  assert.deepEqual(info?.summary, { sheets: [{ name: 'Plan', rows: 3 }] });
  assert.deepEqual(
    s.readUnits(1, x, 'Plan', 2, 3, 10).map((r) => r.text),
    ['Ana | Mostar', 'Ivo | Tuzla']
  );
  assert.equal(s.readUnits(1, x, 'Budzet', 1, 10, 10).length, 1);
  s.close();
});

test('migracija sa v1: postojeći prilozi ostaju (bez vlasnika), a veze sa tekstom rade', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arnox-att-'));
  const path = join(dir, 'att.db');
  try {
    // Baza u obliku v1 (prije vlasnika i XLSX-a).
    const old = new DatabaseSync(path);
    old.exec(`
      CREATE TABLE attachments (id INTEGER PRIMARY KEY NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('pdf','csv')), name TEXT NOT NULL, size INTEGER NOT NULL, units INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE attachment_chunks (id INTEGER PRIMARY KEY NOT NULL, attachment_id INTEGER NOT NULL REFERENCES attachments (id) ON DELETE CASCADE, seq INTEGER NOT NULL, locator TEXT NOT NULL, text TEXT NOT NULL);
      CREATE VIRTUAL TABLE attachment_fts USING fts5(text, chunk_id UNINDEXED);
      INSERT INTO attachments (id, kind, name, size, units) VALUES (7, 'pdf', 'stari.pdf', 10, 1);
      INSERT INTO attachment_chunks (id, attachment_id, seq, locator, text) VALUES (1, 7, 0, 'str. 1', 'stari tekst');
      INSERT INTO attachment_fts (text, chunk_id) VALUES ('stari tekst', 1);
      PRAGMA user_version = 1;
    `);
    old.close();
    const s = new AttachmentStore(path);
    assert.equal(s.describe(1, 7), null, 'stari prilog nema vlasnika');
    assert.equal(s.deleteOwned(1, 7), false);
    s.close();
    // Ponovno otvaranje ne pokreće migracije iznova.
    const again = new AttachmentStore(path);
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
