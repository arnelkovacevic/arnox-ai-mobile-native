// Jezik i flag "ručno izabran": kreiranje ne postavlja flag, promjena korisnika ga postavlja, i vidljivo je u profilu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AccountStore } from './store.js';

test('kreiranje naloga (bez ručnog izbora) ostavlja language_chosen = false', () => {
  const store = new AccountStore(':memory:');
  const id = store.createUser('a@example.com', 'hash', false);
  store.setLanguage(id, 'it', false);
  assert.deepEqual(store.profileOf(id), {
    full_name: null,
    nickname: null,
    has_avatar: false,
    language: 'it',
    language_chosen: false,
  });
});

test('ručna promjena jezika postavlja language_chosen = true', () => {
  const store = new AccountStore(':memory:');
  const id = store.createUser('b@example.com', 'hash', false);
  store.setLanguage(id, 'de');
  const profile = store.profileOf(id);
  assert.equal(profile?.language, 'de');
  assert.equal(profile?.language_chosen, true);
});

test('zadani jezik je "bs" i flag nije postavljen', () => {
  const store = new AccountStore(':memory:');
  const id = store.createUser('c@example.com', 'hash', false);
  const profile = store.profileOf(id);
  assert.equal(profile?.language, 'bs');
  assert.equal(profile?.language_chosen, false);
});
