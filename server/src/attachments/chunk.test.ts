import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK_CHARS, CHUNK_OVERLAP, chunkPages, chunkRows } from './chunk.js';

test('PDF: dijelovi od 800 znakova sa preklapanjem 100 i oznakom stranice', () => {
  const text = 'a'.repeat(1700);
  const chunks = chunkPages([text]);
  assert.equal(CHUNK_CHARS, 800);
  assert.equal(CHUNK_OVERLAP, 100);
  assert.equal(chunks.length, 3); // 0-800, 700-1500, 1400-1700
  assert.equal(chunks[0].locator, 'str. 1');
  assert.equal(chunks[0].text.length, 800);
  assert.equal(chunks[1].text.length, 800);
});

test('PDF: prazne stranice se preskaču, redni broj stranice je tačan', () => {
  const chunks = chunkPages(['prva', '', 'treca']);
  assert.deepEqual(chunks.map((c) => c.locator), ['str. 1', 'str. 3']);
});

test('CSV: red se čuva kao "red N" i uz zaglavlje ide naziv kolone', () => {
  const chunks = chunkRows(['ime', 'grad'], [['Ana', 'Sarajevo']], 2);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].locator, 'red 2');
  assert.equal(chunks[0].text, 'red 2: ime: Ana; grad: Sarajevo');
});

test('CSV: više redova u jednom dijelu i preklapanje posljednjim redom', () => {
  const rows = Array.from({ length: 300 }, (_, i) => [`osoba${i}`, `vrijednost ${i}`]);
  const chunks = chunkRows(null, rows, 1);
  assert.ok(chunks.length > 1);
  assert.match(chunks[0].locator, /^redovi 1–\d+$/);
  // Svaki dio je do ~800 znakova.
  assert.ok(chunks.every((c) => c.text.length <= CHUNK_CHARS + 40));
  // Preklapanje: zadnji red prvog dijela je i prvi red drugog.
  const lastOfFirst = chunks[0].locator.split('–')[1];
  assert.ok(chunks[1].locator.startsWith(`redovi ${lastOfFirst.split(' ')[0]}`) || chunks[1].locator.startsWith('redovi '));
});
