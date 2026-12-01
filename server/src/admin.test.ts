// Admin rute i pravila: pristup samo adminu, kreiranje, onemogućavanje (sa opozivom sesija), zaštite posljednjeg
// admina, limit kreiranja i dnevnik bez e-maila, lozinke i tokena. Lozinke se generišu nasumično i ne ispisuju.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { issueSession } from './auth/session.js';
import { hashPassword } from './auth/password.js';
import { testAuth } from './test/auth-helper.js';
import { updateUserByAdmin } from './admin/users.js';

const A = testAuth(); // administrator (prvi račun)
const LOG: string[] = [];
let server: Server;
let base: string;

// Nasumična lozinka koja ispunjava pravila (nikad se ne ispisuje).
function strongPassword(): string {
  return `Aa1!${randomBytes(9).toString('hex')}`;
}

function req(method: string, path: string, token: string | null, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

before(async () => {
  const app = createApp({
    accounts: A.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'a'.repeat(48) }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 300),
    log: (line) => LOG.push(line),
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('samo admin: korisnik dobija 403 na sve /admin rute', async () => {
  const uid = A.store.createUser(`u-${randomBytes(3).toString('hex')}@test.invalid`, 'hash', false);
  const token = issueSession(A.store, uid).token;
  assert.equal((await req('GET', '/admin/users', token)).status, 403);
  assert.equal((await req('POST', '/admin/users', token, {})).status, 403);
  assert.equal((await req('PATCH', `/admin/users/${uid}`, token, { disabled: true })).status, 403);
  assert.equal((await req('GET', '/admin/users', null)).status, 401);
});

test('kreiranje: uspjeh bez hash-a, dupli e-mail 409, slaba lozinka 400 sa pravilom', async () => {
  const email = `novi-${randomBytes(3).toString('hex')}@test.invalid`;
  const ok = await req('POST', '/admin/users', A.token, { email, password: strongPassword(), role: 'user', full_name: 'Novi Korisnik' });
  assert.equal(ok.status, 201);
  const body = (await ok.json()) as { user: Record<string, unknown> };
  assert.equal(body.user.email, email);
  assert.equal(body.user.role, 'user');
  assert.equal('password_hash' in body.user, false);
  assert.equal(JSON.stringify(body).includes('$'), false, 'nema hash-a u odgovoru');
  const dup = await req('POST', '/admin/users', A.token, { email, password: strongPassword(), role: 'user' });
  assert.equal(dup.status, 409);
  const weak = await req('POST', '/admin/users', A.token, { email: `slab-${randomBytes(3).toString('hex')}@test.invalid`, password: 'abc', role: 'user' });
  assert.equal(weak.status, 400);
  assert.equal(((await weak.json()) as { error: string }).error, 'auth.password_too_short');
});

test('onemogućavanje: sesija se odmah opoziva, prijava daje 403 auth.disabled, omogućavanje ne vraća sesije', async () => {
  const pass = strongPassword();
  const email = `dis-${randomBytes(3).toString('hex')}@test.invalid`;
  const uid = A.store.createUser(email, await hashPassword(pass), false);
  const token = issueSession(A.store, uid).token;
  assert.equal((await req('GET', '/auth/me', token)).status, 200);
  assert.equal((await req('PATCH', `/admin/users/${uid}`, A.token, { disabled: true })).status, 200);
  assert.equal((await req('GET', '/auth/me', token)).status, 401, 'sesija je opozvana');
  const login = await req('POST', '/auth/login', null, { email, password: pass });
  assert.equal(login.status, 403);
  assert.equal(((await login.json()) as { error: string }).error, 'auth.disabled');
  const wrong = await req('POST', '/auth/login', null, { email, password: pass + 'x' });
  assert.equal(wrong.status, 401, 'pogrešna lozinka i dalje daje opštu poruku');
  assert.equal((await req('PATCH', `/admin/users/${uid}`, A.token, { disabled: false })).status, 200);
  const again = await req('POST', '/auth/login', null, { email, password: pass });
  assert.equal(again.status, 200, 'posle omogućavanja prijava radi');
});

test('zaštite: admin ne može sebi da skine ulogu ni da se onemogući (409 admin.last_admin)', async () => {
  const self = A.userId;
  const demote = await req('PATCH', `/admin/users/${self}`, A.token, { role: 'user' });
  assert.equal(demote.status, 409);
  assert.equal(((await demote.json()) as { error: string }).error, 'admin.last_admin');
  assert.equal((await req('PATCH', `/admin/users/${self}`, A.token, { disabled: true })).status, 409);
});

test('posljednji aktivni admin se ne može onemogućiti (provjera pravila)', () => {
  const store = A.store;
  // Lažni admin kao izvršilac: jedini aktivni admin ostaje, pa onemogućavanje mora biti odbijeno.
  const only = store.createUser(`solo-${randomBytes(3).toString('hex')}@test.invalid`, 'hash', true);
  const db = store.database();
  db.prepare('UPDATE users SET is_admin = 0 WHERE is_admin = 1 AND id <> ?').run(only);
  const result = updateUserByAdmin(store, 999999, only, { disabled: true }, () => {});
  assert.deepEqual(result, { kind: 'last_admin' });
  // Vraćanje stanja za ostale testove.
  db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(A.userId);
});

test('limit kreiranja: najviše 10 po satu po administratoru', async () => {
  // Poseban administrator, da prethodni testovi ne troše limit.
  const adminId = A.store.createUser(`lim-admin-${randomBytes(3).toString('hex')}@test.invalid`, 'hash', true);
  const token = issueSession(A.store, adminId).token;
  const codes: number[] = [];
  for (let i = 0; i < 11; i++) {
    const r = await req('POST', '/admin/users', token, { email: `lim-${i}-${randomBytes(2).toString('hex')}@test.invalid`, password: strongPassword(), role: 'user' });
    codes.push(r.status);
  }
  assert.equal(codes.slice(0, 10).every((c) => c === 201), true, `kodovi: ${codes.join(',')}`);
  assert.equal(codes[10], 429);
});

test('dnevnik: bez e-maila, lozinke i tokena', () => {
  const all = LOG.join('\n');
  assert.equal(all.includes(A.token), false);
  assert.equal(/@test\.invalid/.test(all), false);
  assert.equal(/Aa1!/.test(all), false);
  assert.equal(all.includes('ADMIN user_created'), true);
  assert.equal(all.includes('ADMIN user_disabled'), true);
});

test('admin kreira korisnika sa jezikom it: /auth/me tog korisnika vraća it; zadano je bs', async () => {
  const email = `it-${randomBytes(3).toString('hex')}@test.invalid`;
  const pass = strongPassword();
  const created = await req('POST', '/admin/users', A.token, { email, password: pass, role: 'user', full_name: 'Test Italia', language: 'it' });
  assert.equal(created.status, 201);
  const login = await req('POST', '/auth/login', null, { email, password: pass });
  const token = ((await login.json()) as { token: string }).token;
  const me = (await (await req('GET', '/auth/me', token)).json()) as { user: { language: string } };
  assert.equal(me.user.language, 'it');
  const bad = await req('POST', '/admin/users', A.token, { email: `x-${randomBytes(3).toString('hex')}@test.invalid`, password: strongPassword(), role: 'user', language: 'fr' });
  assert.equal(bad.status, 400);
  const def = await req('POST', '/admin/users', A.token, { email: `d-${randomBytes(3).toString('hex')}@test.invalid`, password: strongPassword(), role: 'user' });
  assert.equal(((await def.json()) as { user: { language: string } }).user.language, 'bs');
});
