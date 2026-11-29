import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateChatBody, CHAT_LIMITS } from './chat.js';

const ok = { model: 'qwen3.5:4b', messages: [{ role: 'user', content: 'zdravo' }] };

test('ispravan zahtjev prolazi', () => {
  const r = validateChatBody(ok);
  assert.equal(r.ok, true);
});

test('nepoznato polje na vrhu se odbija', () => {
  const r = validateChatBody({ ...ok, stream: false });
  assert.equal(r.ok, false);
});

test('model: obavezan, dozvoljeni znakovi, najviše 100', () => {
  assert.equal(validateChatBody({ ...ok, model: '' }).ok, false);
  assert.equal(validateChatBody({ ...ok, model: 'a'.repeat(101) }).ok, false);
  assert.equal(validateChatBody({ ...ok, model: 'bad model!' }).ok, false);
  assert.equal(validateChatBody({ ...ok, model: 'library/qwen:7b' }).ok, true);
});

test('poruke: uloga, prazan sadržaj, broj i dužina', () => {
  assert.equal(validateChatBody({ ...ok, messages: [] }).ok, false);
  assert.equal(validateChatBody({ ...ok, messages: [{ role: 'tool', content: 'x' }] }).ok, false);
  assert.equal(validateChatBody({ ...ok, messages: [{ role: 'user', content: '' }] }).ok, false);
  const many = Array.from({ length: CHAT_LIMITS.maxMessages + 1 }, () => ({ role: 'user', content: 'x' }));
  assert.equal(validateChatBody({ ...ok, messages: many }).ok, false);
  const long = { ...ok, messages: [{ role: 'user', content: 'x'.repeat(CHAT_LIMITS.maxMessageChars + 1) }] };
  assert.equal(validateChatBody(long).ok, false);
});

test('ukupna dužina poruka je ograničena', () => {
  const chunk = 'y'.repeat(CHAT_LIMITS.maxMessageChars);
  const messages = Array.from({ length: 5 }, () => ({ role: 'user', content: chunk }));
  assert.equal(validateChatBody({ ...ok, messages }).ok, false);
});

test('opcije: samo temperature, između 0 i 2', () => {
  assert.equal(validateChatBody({ ...ok, options: { temperature: 0.7 } }).ok, true);
  assert.equal(validateChatBody({ ...ok, options: { temperature: 3 } }).ok, false);
  assert.equal(validateChatBody({ ...ok, options: { num_ctx: 4096 } }).ok, false);
  assert.equal(validateChatBody({ ...ok, options: 'x' }).ok, false);
});

test('greška validacije ne sadrži vrijednost poruke', () => {
  const secret = 'TAJNA-PORUKA-123';
  const r = validateChatBody({ model: 'm', messages: [{ role: 'nope', content: secret }] });
  assert.equal(r.ok, false);
  assert.ok(!JSON.stringify(r).includes(secret));
});

test('think: opcionalno boolean, drugi tip se odbija', () => {
  assert.equal(validateChatBody({ ...ok, think: false }).ok, true);
  assert.equal(validateChatBody({ ...ok, think: 'da' }).ok, false);
});
