// Čitanje slike: samo vlasnik, tačni bajtovi, 404 za tuđe i nepostojeće, 401 bez sesije.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { issueSession } from './auth/session.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const TOKEN = 'k'.repeat(48);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('BAJTOVI-ZA-CITANJE-1234')]);
let fake: FakeOllama;
let server: Server;
let base: string;
let store: AttachmentStore;
let otherToken: string;

before(async () => {
  fake = await startFakeOllama();
  store = new AttachmentStore(':memory:');
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools: [],
    attachments: store,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const otherId = AUTH.store.createUser('treci@example.test', 'hash-not-used', false);
  otherToken = issueSession(AUTH.store, otherId).token;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
});

async function get(path: string, token?: string): Promise<{ status: number; body: Buffer; type: string | null }> {
  const res = await fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') };
}

test('vlasnik dobija tačne bajtove i tip slike', async () => {
  const id = store.insertImage(AUTH.userId, 'image/jpeg', JPEG, 'slika.jpg');
  const r = await get(`/attachments/${id}/image`, AUTH.token);
  assert.equal(r.status, 200);
  assert.equal(r.type, 'image/jpeg');
  assert.ok(r.body.equals(JPEG));
});

test('tuđa slika, nepostojeća i ne-slika daju 404', async () => {
  const id = store.insertImage(AUTH.userId, 'image/jpeg', JPEG, 'slika.jpg');
  assert.equal((await get(`/attachments/${id}/image`, otherToken)).status, 404);
  assert.equal((await get('/attachments/999999/image', AUTH.token)).status, 404);
  const pdfId = store.insert({ ownerId: AUTH.userId, kind: 'pdf', name: 'a.pdf', size: 1, units: 1, summary: {} }, [], []);
  assert.equal((await get(`/attachments/${pdfId}/image`, AUTH.token)).status, 404);
});

test('bez sesije: 401', async () => {
  const id = store.insertImage(AUTH.userId, 'image/jpeg', JPEG, 'slika.jpg');
  assert.equal((await get(`/attachments/${id}/image`)).status, 401);
});
