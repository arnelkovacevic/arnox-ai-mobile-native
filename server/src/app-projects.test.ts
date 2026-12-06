// Projekti na serveru: vlasništvo, upis, lista, brisanje (razgovori ostaju), i veza razgovora sa projektom.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { HistoryStore } from './history/store.js';
import { issueSession } from './auth/session.js';
import { testAuth } from './test/auth-helper.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';

const AUTH = testAuth();
const OTHER_ID = AUTH.store.createUser('drugi-projekat@example.com', 'test-hash-not-used', false);
const OTHER_TOKEN = issueSession(AUTH.store, OTHER_ID).token;
let fake: FakeOllama;
let server: Server;
let base: string;

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'p'.repeat(48) }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    history: new HistoryStore(AUTH.store.database()),
    tools: [],
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
});

function api(method: string, path: string, body?: unknown, token = AUTH.token): Promise<Response> {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('projekat se upisuje, vidi se u listi i vraća naziv i upute', async () => {
  const id = randomUUID();
  assert.equal((await api('PUT', `/projects/${id}`, { name: '  Plan  putovanja ', instructions: 'Piši kratko.' })).status, 200);
  const list = (await (await api('GET', '/projects')).json()) as { projects: { id: string; name: string; instructions: string }[] };
  const found = list.projects.find((p) => p.id === id);
  assert.deepEqual(found && { name: found.name, instructions: found.instructions }, { name: 'Plan putovanja', instructions: 'Piši kratko.' });
});

test('tuđi projekat se ne vidi, ne mijenja i ne briše', async () => {
  const id = randomUUID();
  await api('PUT', `/projects/${id}`, { name: 'Moj' });
  const other = (await (await api('GET', '/projects', undefined, OTHER_TOKEN)).json()) as { projects: { id: string }[] };
  assert.equal(other.projects.some((p) => p.id === id), false);
  assert.equal((await api('PUT', `/projects/${id}`, { name: 'Tuđi' }, OTHER_TOKEN)).status, 404);
  assert.equal((await api('DELETE', `/projects/${id}`, undefined, OTHER_TOKEN)).status, 404);
});

test('razgovor se veže za projekat, a brisanje projekta ga ostavlja (razgovor ostaje)', async () => {
  const proj = randomUUID();
  const conv = randomUUID();
  await api('PUT', `/projects/${proj}`, { name: 'Radni' });
  await api('PUT', `/conversations/${conv}`, { title: 'Razgovor' });
  assert.equal((await api('PUT', `/conversations/${conv}`, { project_id: proj })).status, 200);
  const list = (await (await api('GET', '/conversations')).json()) as { conversations: { id: string; project_id: string | null }[] };
  assert.equal(list.conversations.find((c) => c.id === conv)?.project_id, proj);
  assert.equal((await api('DELETE', `/projects/${proj}`)).status, 204);
  const after2 = (await (await api('GET', '/conversations')).json()) as { conversations: { id: string; project_id: string | null }[] };
  const c = after2.conversations.find((x) => x.id === conv);
  assert.ok(c, 'razgovor ostaje');
  assert.equal(c.project_id, null);
});

test('razgovor se ne može vezati za tuđi projekat ili nepostojeći', async () => {
  const conv = randomUUID();
  await api('PUT', `/conversations/${conv}`, { title: 'X' });
  const tuđi = randomUUID();
  await api('PUT', `/projects/${tuđi}`, { name: 'Tuđi' }, OTHER_TOKEN);
  const r = await api('PUT', `/conversations/${conv}`, { project_id: tuđi });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { error: 'project_not_found' });
});

test('loš ulaz za projekat: prazan naziv 400, bez sesije 401', async () => {
  const id = randomUUID();
  assert.equal((await api('PUT', `/projects/${id}`, { name: '   ' })).status, 400);
  assert.equal((await fetch(base + `/projects/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"name":"x"}' })).status, 401);
});
