import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, validatePassword, verifyPassword } from './password.js';
import { AccountStore } from './store.js';
import { issueSession, resolveSession, SESSION_DAYS, hashToken, bearerToken } from './session.js';
import { login, LOGIN_MAX_PER_EMAIL, LOGIN_WINDOW_MS } from './login.js';

test('hash lozinke: ispravna prolazi, pogrešna ne, isti unos daje različit hash (sol)', async () => {
  const h1 = await hashPassword('Dobra-Lozinka-1');
  const h2 = await hashPassword('Dobra-Lozinka-1');
  assert.notEqual(h1, h2);
  assert.equal(await verifyPassword('Dobra-Lozinka-1', h1), true);
  assert.equal(await verifyPassword('Losa-Lozinka-1', h1), false);
  assert.equal(await verifyPassword('x', 'nesto-neispravno'), false);
  assert.match(h1, /^scrypt\$131072\$8\$1\$/);
});

test('pravila lozinke: svaki kriterijum pada zasebno', () => {
  assert.equal(validatePassword('Kratka-1a'), 'auth.password_too_short'); // 9 znakova
  assert.equal(validatePassword('velika-slova-1!'), 'auth.password_needs_upper');
  assert.equal(validatePassword('MALA-SLOVA-1!!'), 'auth.password_needs_lower');
  assert.equal(validatePassword('Bez-Cifre-Nema!'), 'auth.password_needs_digit');
  assert.equal(validatePassword('BezSpecijalnog1A'), 'auth.password_needs_special');
  assert.equal(validatePassword('aaaaaaaaaaaaaa'), 'auth.password_needs_upper');
  assert.equal(validatePassword('Dobra-Lozinka-1'), null);
});

test('sesija: važi, opozvana ne važi, istekla ne važi, a token se u bazi čuva kao hash', () => {
  const store = new AccountStore(':memory:');
  const uid = store.createUser('a@b.cc', 'h', false);
  const now = 1_000_000;
  const s = issueSession(store, uid, now);
  assert.ok(resolveSession(store, s.token, now + 1));
  assert.equal(store.findSessionByTokenHash(s.token)?.token_hash, undefined);
  assert.equal(store.findSessionByTokenHash(hashToken(s.token))?.user_id, uid);
  // Istek: 90 dana od zadnjeg korištenja.
  assert.equal(resolveSession(store, s.token, now + SESSION_DAYS * 24 * 3600 * 1000 + 10), null);
  // Opoziv.
  const s2 = issueSession(store, uid, now);
  const r = resolveSession(store, s2.token, now);
  store.revokeSession(r!.sessionId, now);
  assert.equal(resolveSession(store, s2.token, now), null);
  store.close();
});

test('klizni rok: svaki zahtjev produžava sesiju', () => {
  const store = new AccountStore(':memory:');
  const uid = store.createUser('a@b.cc', 'h', false);
  const s = issueSession(store, uid, 1000);
  const later = 1000 + 30 * 24 * 3600 * 1000;
  const r = resolveSession(store, s.token, later);
  assert.ok(r);
  assert.ok(r!.expiresAt > s.expiresAt);
  store.close();
});

test('Bearer zaglavlje: ispravan oblik, ostalo je null', () => {
  assert.equal(bearerToken('Bearer abc'), 'abc');
  assert.equal(bearerToken('bearer  abc '), 'abc');
  assert.equal(bearerToken('Basic abc'), null);
  assert.equal(bearerToken(undefined), null);
});

test('prijava: tačno, pogrešna lozinka i nepostojeći e-mail daju isti tip odgovora', async () => {
  const store = new AccountStore(':memory:');
  const uid = store.createUser('arnel@example.com', await hashPassword('Dobra-Lozinka-1'), true);
  const ok = await login(store, '  Arnel@Example.com ', 'Dobra-Lozinka-1', '1.1.1.1');
  assert.equal(ok.kind, 'ok');
  assert.equal((await login(store, 'arnel@example.com', 'Losa-Lozinka-1', '1.1.1.1')).kind, 'invalid');
  assert.equal((await login(store, 'nema@example.com', 'Losa-Lozinka-1', '1.1.1.1')).kind, 'invalid');
  assert.ok(store.findUserById(uid)?.last_login_at);
  store.close();
});

test('ograničenje: 5 pokušaja po e-mailu u 10 minuta, uspjeh ne briše pokušaje', async () => {
  const store = new AccountStore(':memory:');
  store.createUser('x@example.com', await hashPassword('Dobra-Lozinka-1'), false);
  const now = Date.now();
  for (let i = 0; i < LOGIN_MAX_PER_EMAIL; i++) {
    assert.equal((await login(store, 'x@example.com', 'pogresna', '2.2.2.2', now)).kind, 'invalid');
  }
  assert.equal((await login(store, 'x@example.com', 'Dobra-Lozinka-1', '2.2.2.2', now)).kind, 'rate_limited');
  // Poslije prozora ponovo može.
  assert.equal((await login(store, 'x@example.com', 'Dobra-Lozinka-1', '2.2.2.2', now + LOGIN_WINDOW_MS + 1)).kind, 'ok');
  store.close();
});

test('hash i token nikad nisu u javnom objektu prijave', async () => {
  const store = new AccountStore(':memory:');
  const h = await hashPassword('Dobra-Lozinka-1');
  store.createUser('y@example.com', h, false);
  const res = await login(store, 'y@example.com', 'Dobra-Lozinka-1', '3.3.3.3');
  assert.equal(res.kind, 'ok');
  const json = JSON.stringify(res);
  assert.ok(!json.includes(h));
  assert.ok(!json.includes('password'));
  assert.ok(store.listUsers().every((u) => !('password_hash' in u)));
  store.close();
});
