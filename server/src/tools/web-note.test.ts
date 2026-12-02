import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citationCheck, isCurrentQuestion, romeDate, webSystemNote, WEB_NOT_VERIFIED_TEXT } from './web-note.js';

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

test('provjera citata: svaki [n] mora biti izvor ovog odgovora', () => {
  assert.equal(citationCheck('Inter je pobijedio 2:1 [1].', 2), 'cited');
  assert.equal(citationCheck('Nisam pronašao potvrdu u izvorima.', 0), 'cited');
  assert.equal(citationCheck('Inter je pobijedio 2:1.', 2), 'uncited');
  // Izmišljen izvor: odgovor se označava kao neispravan, čak i kad ima i ispravnih citata.
  assert.equal(citationCheck('Pobijedio je [7].', 2), 'invalid');
  assert.equal(citationCheck('Pobijedio je [1] i [7].', 2), 'invalid');
  // Nema izvora u odgovoru: svaki citat je neispravan.
  assert.equal(citationCheck('Danas je ponedjeljak. [1]', 0), 'invalid');
});

test('aktuelno pitanje: vijesti, rezultati, cijene, vrijeme, danas', () => {
  assert.equal(isCurrentQuestion('Koje su vijesti iz BiH?'), true);
  assert.equal(isCurrentQuestion('Kada je sljedeća utakmica Lige prvaka?'), true);
  assert.equal(isCurrentQuestion('Kolika je cijena goriva danas'), true);
  assert.equal(isCurrentQuestion('Kakvo će biti vrijeme sutra'), true);
  assert.equal(isCurrentQuestion('Koji je danas dan?'), true);
  // Nije aktuelno: opšta pitanja i "sada" u običnom značenju.
  assert.equal(isCurrentQuestion('Napiši mi pjesmu o moru'), false);
  assert.equal(isCurrentQuestion('Sada napiši kratak tekst'), false);
  // "kurs" bez valute je predmet, ne kurs.
  assert.equal(isCurrentQuestion('Kurs njemačkog za početnike'), false);
  assert.equal(isCurrentQuestion('Kurs eura'), true);
});

test('odgovor koji nije provjeren ne sadrži citate', () => {
  assert.equal(/\[\d+\]/.test(WEB_NOT_VERIFIED_TEXT), false);
  assert.ok(WEB_NOT_VERIFIED_TEXT.startsWith('Nije provjereno'));
});
