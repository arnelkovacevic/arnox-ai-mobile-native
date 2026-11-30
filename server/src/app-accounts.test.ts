// Prijava, sesija i odjava preko HTTP-a. SERVER_TOKEN ne prolazi na čet rute.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AccountStore } from './auth/store.js';
import { hashPassword } from './auth/password.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';

const TOKEN = 'k'.repeat(48);
const PASSWORD = 'Dobra-Lozinka-1';
let fake: FakeOllama;
let server: Server;
let base: string;
let store: AccountStore;

before(async () => {
  fake = await startFakeOllama();
  store = new AccountStore(':memory:');
  store.createUser('arnel@example.com', await hashPassword(PASSWORD), true);
  const app = createApp({
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    accounts: store,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
  store.close();
});

async function login(email: string, password: string): Promise<Response> {
  return fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

test('prijava: tačni podaci vraćaju token i korisnika; greška je ista za pogrešnu lozinku i nepostojeći e-mail', async () => {
  const ok = await login('arnel@example.com', PASSWORD);
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as { token: string; user: { email: string; is_admin: boolean } };
  assert.ok(body.token.length > 30);
  assert.equal(body.user.is_admin, true);
  const wrong = await login('arnel@example.com', 'Losa-Lozinka-1');
  const none = await login('nema@example.com', 'Losa-Lozinka-1');
  assert.equal(wrong.status, 401);
  assert.equal(none.status, 401);
  assert.equal(await wrong.text(), await none.text());
});

test('/auth/me radi sa sesijom; SERVER_TOKEN ne prolazi na čet rutu', async () => {
  const body = (await (await login('arnel@example.com', PASSWORD)).json()) as { token: string };
  const me = await fetch(base + '/auth/me', { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(me.status, 200);
  const chat = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'x' }] }),
  });
  assert.equal(chat.status, 401);
});

test('odjava opoziva sesiju: isti token daje 401 posle logout-a', async () => {
  const body = (await (await login('arnel@example.com', PASSWORD)).json()) as { token: string };
  const auth = { Authorization: `Bearer ${body.token}` };
  assert.equal((await fetch(base + '/models', { headers: auth })).status, 200);
  assert.equal((await fetch(base + '/auth/logout', { method: 'POST', headers: auth })).status, 204);
  assert.equal((await fetch(base + '/models', { headers: auth })).status, 401);
  assert.equal((await fetch(base + '/auth/me', { headers: auth })).status, 401);
});

test('prijava: rate limit posle pet neuspjelih pokušaja (429 auth.rate_limited)', async () => {
  for (let i = 0; i < 5; i++) await login('mali@example.com', 'pogresna');
  const res = await login('mali@example.com', PASSWORD);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: 'auth.rate_limited' });
});

test('prijava: neispravan zahtjev (bez e-maila, bez JSON-a) je 400/415', async () => {
  const noEmail = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'x' }) });
  assert.equal(noEmail.status, 400);
  const text = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
  assert.equal(text.status, 415);
});

test('sesija istekla u bazi: 401', async () => {
  const body = (await (await login('arnel@example.com', PASSWORD)).json()) as { token: string };
  // Istek se simulira direktno u bazi: postavi expires_at u prošlost.
  (store as unknown as { db: { exec(s: string): void } }).db.exec("UPDATE sessions SET expires_at = 0");
  const res = await fetch(base + '/auth/me', { headers: { Authorization: `Bearer ${body.token}` } });
  assert.equal(res.status, 401);
});
