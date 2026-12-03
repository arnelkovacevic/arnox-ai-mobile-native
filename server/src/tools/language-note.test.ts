// Prepoznavanje jezika poruke i uputa o jeziku odgovora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectReplyLanguage, languageNoteFor } from './language-note.js';

test('prepoznaje italijanski, bosanski, engleski i njemački', () => {
  assert.equal(detectReplyLanguage('Ciao, come stai? Puoi aiutarmi con la pizza?'), 'Italian');
  assert.equal(detectReplyLanguage('Kako si danas? Možeš li mi pomoći sa tekstom?'), 'Bosnian');
  assert.equal(detectReplyLanguage('What is the weather like in Rome today, and how is it?'), 'English');
  assert.equal(detectReplyLanguage('Wie spät ist es und was ist das?'), 'German');
});

test('kratak ili neodređen tekst nema jezik', () => {
  assert.equal(detectReplyLanguage('ok'), null);
  assert.equal(detectReplyLanguage('2026'), null);
});

test('uputa navodi jezik kad je poznat', () => {
  assert.match(languageNoteFor('Ciao, come stai? Puoi aiutarmi?'), /Italian only/);
  assert.match(languageNoteFor('ok'), /same language as the user/);
});
