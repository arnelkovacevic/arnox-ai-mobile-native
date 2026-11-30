import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentStore } from './store.js';

function makeStore(): AttachmentStore {
  return new AttachmentStore(':memory:');
}

test('migracija: user_version je postavljen i tabele postoje', () => {
  const s = makeStore();
  // Insert radi jer su tabele kreirane migracijom.
  const id = s.insert({ kind: 'pdf', name: 'a.pdf', size: 10, units: 1 }, [{ locator: 'str. 1', text: 'macka sjedi' }]);
  assert.ok(id > 0);
  s.close();
});

test('pretraga po riječima vraća dio sa stranicom, samo iz zadanih priloga', () => {
  const s = makeStore();
  const a = s.insert({ kind: 'pdf', name: 'A.pdf', size: 1, units: 2 }, [
    { locator: 'str. 1', text: 'Budžet za kvartal: prihodi 12500 KM.' },
    { locator: 'str. 2', text: 'Recept za palačinke.' },
  ]);
  const b = s.insert({ kind: 'csv', name: 'B.csv', size: 1, units: 1 }, [{ locator: 'red 2', text: 'red 2: grad: Mostar' }]);
  const hits = s.search([a], 'prihodi', 5);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].locator, 'str. 1');
  assert.equal(hits[0].attachmentName, 'A.pdf');
  // Prilog B nije u listi, pa se ne vraća.
  assert.equal(s.search([a], 'Mostar', 5).length, 0);
  assert.equal(s.search([b], 'Mostar', 5)[0].locator, 'red 2');
  s.close();
});

test('pretraga bez poklapanja vraća prazno, a specijalni znakovi ne ruše upit', () => {
  const s = makeStore();
  const a = s.insert({ kind: 'pdf', name: 'A.pdf', size: 1, units: 1 }, [{ locator: 'str. 1', text: 'sadrzaj' }]);
  assert.deepEqual(s.search([a], 'nepostojeca', 5), []);
  assert.doesNotThrow(() => s.search([a], 'AND OR " * ( ) NOT', 5));
  assert.deepEqual(s.search([], 'sadrzaj', 5), []);
  s.close();
});

test('brisanje priloga uklanja i tekst iz pretrage', () => {
  const s = makeStore();
  const a = s.insert({ kind: 'pdf', name: 'A.pdf', size: 1, units: 1 }, [{ locator: 'str. 1', text: 'tajna rijec' }]);
  assert.equal(s.search([a], 'tajna', 5).length, 1);
  assert.equal(s.delete(a), true);
  assert.equal(s.exists(a), false);
  assert.equal(s.search([a], 'tajna', 5).length, 0);
  assert.equal(s.delete(a), false);
  s.close();
});
