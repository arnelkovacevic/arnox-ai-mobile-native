// Provjera claimsCalendarAction: hvata tvrdnje o upisu događaja/podsjetnika na bosanskom i italijanskom,
// a ne hvata obične rečenice o kalendaru (npr. prikaz postojećih događaja).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimsCalendarAction } from './action-note.js';

test('bosanske tvrdnje o upisu se prepoznaju', () => {
  assert.equal(claimsCalendarAction('Kreirao sam događaj za sutra u 10h.'), true);
  assert.equal(claimsCalendarAction('Upisao sam podsjetnik da pozoveš doktora.'), true);
  assert.equal(claimsCalendarAction('Dodao sam događaj u tvoj kalendar.'), true);
});

test('italijanske tvrdnje o upisu se prepoznaju', () => {
  assert.equal(claimsCalendarAction("Ho creato l'evento per oggi alle 8:45."), true);
  assert.equal(claimsCalendarAction('Evento creato con successo.'), true);
  assert.equal(claimsCalendarAction('Ho aggiunto un promemoria per domani.'), true);
});

test('obične rečenice o kalendaru se ne prepoznaju kao tvrdnja o upisu', () => {
  assert.equal(claimsCalendarAction('Danas imaš sastanak u 10h i doktora u 15h.'), false);
  assert.equal(claimsCalendarAction('Nisam uspio da upišem događaj, pokušaj ponovo.'), false);
  assert.equal(claimsCalendarAction('Koji je tvoj sljedeći slobodan termin?'), false);
});
