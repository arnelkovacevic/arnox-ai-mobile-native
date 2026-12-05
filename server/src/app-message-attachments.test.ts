// Veza prilog-poruka na serveru: vlasništvo (404 za cijeli zahtjev), čitanje uz poruke, kaskada i odvezivanje.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { HistoryStore } from './history/store.js';
import { issueSession } from './auth/session.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const OTHER_ID = AUTH.store.createUser('drugi@example.com', 'test-hash-not-used', false);
const OTHER_TOKEN = issueSession(AUTH.store, OTHER_ID).token;

let server: Server;
let base: string;
let attachments: AttachmentStore;
let history: HistoryStore;

before(async () => {
  attachments = new AttachmentStore(':memory:');
  history = new HistoryStore(AUTH.store.database());
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'm'.repeat(48) }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 500),
    log: () => {},
    attachments,
    history,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  attachments.close();
});

// Prilog vlasnika AUTH (csv sa jednim redom).
function ownAttachment(ownerId: number): number {
  return attachments.insert({ ownerId, kind: 'csv', name: 'podaci.csv', size: 10, units: 1, summary: {} }, [], []);
}

function api(method: string, path: string, body: unknown, token = AUTH.token): Promise<Response> {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function messageRow(id: string, content: string, attachmentIds?: number[], createdAt: number = Date.now()) {
  return { id, role: 'user', content, status: 'complete', model: null, meta: null, created_at: createdAt, ...(attachmentIds ? { attachment_ids: attachmentIds } : {}) };
}

function linkCount(): number {
  return Number((AUTH.store.database().prepare('SELECT COUNT(*) AS c FROM message_attachments').get() as { c: number }).c);
}

test('batch poruka sa prilogom: veza se upisuje i GET poruka vraća prilog (bez teksta)', async () => {
  const conv = randomUUID();
  const msg = randomUUID();
  const att = ownAttachment(AUTH.userId);
  assert.equal((await api('PUT', `/conversations/${conv}`, { title: 'Test' })).status < 300, true);
  const res = await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(msg, 'pitanje', [att])] });
  assert.equal(res.status, 200);
  const got = (await (await api('GET', `/conversations/${conv}/messages`, undefined)).json()) as { messages: { id: string; attachments: Record<string, unknown>[] }[] };
  const m = got.messages.find((x) => x.id === msg);
  assert.ok(m);
  assert.deepEqual(m.attachments, [{ id: att, name: 'podaci.csv', kind: 'csv', size: 10, status: 'ready' }]);
  assert.equal(Object.keys(m.attachments[0]).includes('text'), false);
});

test('tuđi prilog ili nepostojeći id: 404 za cijeli zahtjev, bez upisa poruke', async () => {
  const conv = randomUUID();
  const msg = randomUUID();
  const foreign = ownAttachment(AUTH.userId);
  await api('PUT', `/conversations/${conv}`, { title: 'Drugi' }, OTHER_TOKEN);
  const before = linkCount();
  const res = await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(msg, 'x', [foreign])] }, OTHER_TOKEN);
  assert.equal(res.status, 404);
  const missing = await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(randomUUID(), 'y', [999999])] }, OTHER_TOKEN);
  assert.equal(missing.status, 404);
  assert.equal(linkCount(), before);
});

test('/chat sa tuđim prilogom: 404 prije modela, bez upisa', async () => {
  const foreign = ownAttachment(AUTH.userId);
  const res = await api('POST', '/chat', {
    model: 'alfa:1b',
    messages: [{ role: 'user', content: 'x' }],
    attachment_ids: [foreign],
    conversation_id: randomUUID(),
    user_message_id: randomUUID(),
    assistant_message_id: randomUUID(),
  }, OTHER_TOKEN);
  assert.equal(res.status, 404);
});

test('više od 5 priloga po poruci: 400', async () => {
  const conv = randomUUID();
  await api('PUT', `/conversations/${conv}`, { title: 'Pet' });
  const ids = Array.from({ length: 6 }, () => ownAttachment(AUTH.userId));
  const res = await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(randomUUID(), 'z', ids)] });
  assert.equal(res.status, 400);
});

test('brisanje poruke briše vezu, ali ne i prilog', async () => {
  const conv = randomUUID();
  const first = randomUUID();
  const later = randomUUID();
  const att = ownAttachment(AUTH.userId);
  await api('PUT', `/conversations/${conv}`, { title: 'Brisanje' });
  const t0 = Date.now() - 60_000;
  await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(first, 'prvo', undefined, t0), messageRow(later, 'drugo', [att], t0 + 10)] });
  // Uređivanje prve poruke sa odsijecanjem briše sve poslije nje (uključujući "drugo").
  const edit = await api('PUT', `/conversations/${conv}/messages/${first}`, { content: 'prvo v2', truncate_after: true, updated_at: Date.now() + 1000 });
  assert.equal(edit.status, 200);
  const got = (await (await api('GET', `/conversations/${conv}/messages`, undefined)).json()) as { messages: { id: string }[] };
  assert.equal(got.messages.some((x) => x.id === later), false);
  assert.notEqual(attachments.describe(AUTH.userId, att), null, 'prilog ostaje');
});

test('brisanje priloga odvezuje ga od poruka', async () => {
  const conv = randomUUID();
  const msg = randomUUID();
  const att = ownAttachment(AUTH.userId);
  await api('PUT', `/conversations/${conv}`, { title: 'Odvezivanje' });
  await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(msg, 'sa prilogom', [att])] });
  const del = await api('DELETE', `/attachments/${att}`, undefined);
  assert.equal(del.status, 200);
  const got = (await (await api('GET', `/conversations/${conv}/messages`, undefined)).json()) as { messages: { id: string; attachments: unknown[] }[] };
  assert.deepEqual(got.messages.find((x) => x.id === msg)?.attachments, []);
});

test('brisanje razgovora briše i njegove priloge sa servera', async () => {
  const conv = randomUUID();
  const msg = randomUUID();
  const att = ownAttachment(AUTH.userId);
  await api('PUT', `/conversations/${conv}`, { title: 'Za brisanje' });
  await api('POST', `/conversations/${conv}/messages`, { messages: [messageRow(msg, 'prilog', [att])] });
  const before = attachments.usageFor(AUTH.userId).documents.count;
  const res = await api('DELETE', `/conversations/${conv}`, undefined);
  assert.equal(res.status, 204);
  assert.equal(attachments.usageFor(AUTH.userId).documents.count, before - 1);
  assert.equal(attachments.deleteOwned(AUTH.userId, att), false, 'prilog više ne postoji');
});
