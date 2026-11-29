import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerIsCited, romeDate, webSystemNote } from './web-note.js';

test('datum je u zoni Europe/Rome, ne UTC', () => {
  // 29. novembar 23:30 UTC je već 30. novembar u Rimu.
  assert.equal(romeDate(new Date('2026-11-29T23:30:00Z')).iso, '2026-11-30');
  assert.equal(romeDate(new Date('2026-11-29T22:30:00Z')).iso, '2026-11-29');
});

test('dan u sedmici se računa iz datuma u Rimu', () => {
  // 30. novembar 2026. je ponedjeljak.
  assert.equal(romeDate(new Date('2026-11-30T10:00:00Z')).weekday, 'ponedjeljak');
});

test('uputa sadrži datum i pravilo o izvorima', () => {
  const note = webSystemNote(new Date('2026-11-30T10:00:00Z'));
  assert.ok(note.includes('2026-11-30'));
  assert.ok(note.includes('ISKLJUČIVO'));
  assert.ok(note.includes('[1]'));
  assert.ok(note.includes('Nisam pronašao potvrdu u izvorima.'));
});

test('provjera odgovora: citat mora postojati među izvorima ili priznanje', () => {
  assert.equal(answerIsCited('Inter je pobijedio 2:1 [1].', 2), true);
  assert.equal(answerIsCited('Nisam pronašao potvrdu u izvorima.', 0), true);
  assert.equal(answerIsCited('Inter je pobijedio 2:1.', 2), false);
  // Nema izvora u odgovoru: [1] ne postoji, pa nije potvrđeno.
  assert.equal(answerIsCited('Danas je ponedjeljak. [1]', 0), false);
  assert.equal(answerIsCited('Pobijedio je [7].', 2), false);
});
