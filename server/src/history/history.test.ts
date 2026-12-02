// Razgovori na serveru: upis iz /chat, Stop, izolacija korisnika, brisanje, idempotentnost, UUID, logovi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createOllamaClient } from '../ollama.js';
import { AccountStore } from '../auth/store.js';
import { issueSession } from '../auth/session.js';
import { HistoryStore } from './store.js';
import { startFakeOllama, type FakeOllama } from '../test/fake-ollama.js';

const TOKEN = 'h'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let accounts: AccountStore;
let history: HistoryStore;
let logs: string[];
let alice: string;
let bob: string;
let aliceId: number;

before(async () => {
  fake = await startFakeOllama();
  accounts = new AccountStore(':memory:');
  history = new HistoryStore(accounts.database());
  aliceId = accounts.createUser('alice@example.com', 'x', false);
  const bobId = accounts.createUser('bob@example.com', 'x', false);
  alice = issueSession(accounts, aliceId).token;
  bob = issueSession(accounts, bobId).token;
  logs = [];
  const app = createApp({
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: (l) => logs.push(l),
    heartbeatMs: 60_000,
    accounts,
    history,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
  accounts.close();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string, method: string, path: string, body?: unknown) =>
  fetch(base + path, {
    method,
    headers: { ...auth(t), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function chatWithIds(token: string, convId: string, userMsg: string, mode: 'chat-ok' | 'chat-hang' = 'chat-ok'): Promise<{ text: string; userId: string; asstId: string }> {
  fake.setMode(mode);
  const userId = randomUUID();
  const asstId = randomUUID();
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(token) },
    body: JSON.stringify({
      model: 'alfa:1b',
      messages: [{ role: 'user', content: userMsg }],
      conversation_id: convId,
      user_message_id: userId,
      assistant_message_id: asstId,
    }),
  });
  return { text: await res.text(), userId, asstId };
}

function rowsOf(convId: string): { role: string; status: string; content: string }[] {
  return accounts
    .database()
    .prepare('SELECT role, status, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(convId) as { role: string; status: string; content: string }[];
}

test('/chat sa ID-jevima upisuje korisničku i asistentovu poruku (complete)', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Test' });
  const r = await chatWithIds(alice, conv, 'Zdravo, kako si?');
  assert.ok(r.text.includes('event: done'));
  const rows = rowsOf(conv);
  assert.deepEqual(rows.map((x) => [x.role, x.status]), [
    ['user', 'complete'],
    ['assistant', 'complete'],
  ]);
  assert.equal(rows[0].content, 'Zdravo, kako si?');
});

// Posao odgovora ne zavisi od veze: prekid veze ga NE zaustavlja (ostaje u toku dok ga ne zaustavi Stop).
async function startHangingChat(): Promise<{ jobId: string; conv: string; controller: AbortController; seen: string }> {
  const conv = randomUUID();
  const controller = new AbortController();
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(alice) },
    body: JSON.stringify({
      model: 'alfa:1b',
      messages: [{ role: 'user', content: 'Dugo pitanje' }],
      conversation_id: conv,
      user_message_id: randomUUID(),
      assistant_message_id: randomUUID(),
    }),
    signal: controller.signal,
  });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let seen = '';
  while (!seen.includes('Zdra')) {
    const { value, done } = await reader.read();
    if (done) break;
    seen += dec.decode(value);
  }
  const jobId = /event: job\ndata: \{"id":"([0-9a-f-]{36})"\}/.exec(seen)?.[1] ?? '';
  return { jobId, conv, controller, seen };
}

function jobStatus(jobId: string): string | undefined {
  const row = accounts.database().prepare('SELECT status FROM jobs WHERE id = ?').get(jobId) as { status: string } | undefined;
  return row?.status;
}

test('posao: prekid veze NE zaustavlja odgovor (status ostaje running)', async () => {
  fake.setMode('chat-hang');
  const { jobId, controller } = await startHangingChat();
  controller.abort();
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(jobId.length === 36, 'server šalje id posla');
  assert.equal(jobStatus(jobId), 'running');
  // Kraj: ručni Stop (inače posao ostaje u toku do isteka vremena).
  const stop = await json(alice, 'POST', '/chat/stop', { job_id: jobId });
  assert.equal(stop.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(jobStatus(jobId), 'stopped');
});

test('Stop: /chat/stop zaustavlja posao i upisuje djelimičan odgovor kao stopped', async () => {
  fake.setMode('chat-hang');
  const { jobId, conv } = await startHangingChat();
  const stop = await json(alice, 'POST', '/chat/stop', { job_id: jobId });
  assert.equal(stop.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  const asst = rowsOf(conv).find((x) => x.role === 'assistant');
  assert.ok(asst, 'djelimičan odgovor mora biti upisan');
  assert.equal(asst.status, 'stopped');
  assert.ok(asst.content.startsWith('Zdra'));
});

test('Stop: tuđ posao se ne zaustavlja (404), nepostojeći id je 400', async () => {
  fake.setMode('chat-hang');
  const { jobId, controller } = await startHangingChat();
  assert.equal((await json(bob, 'POST', '/chat/stop', { job_id: jobId })).status, 404);
  assert.equal((await json(alice, 'POST', '/chat/stop', { job_id: 'nije-id' })).status, 400);
  // Vlasnik ga zaustavlja da test ne ostane otvoren.
  await json(alice, 'POST', '/chat/stop', { job_id: jobId });
  controller.abort();
});

test('izolacija: korisnik B ne vidi, ne mijenja i ne briše razgovor korisnika A (404)', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Tajna' });
  assert.equal((await json(bob, 'GET', `/conversations/${conv}/messages`)).status, 404);
  assert.equal((await json(bob, 'PUT', `/conversations/${conv}`, { title: 'Ukradeno' })).status, 404);
  assert.equal((await json(bob, 'DELETE', `/conversations/${conv}`)).status, 404);
  const bobList = (await (await json(bob, 'GET', '/conversations')).json()) as { conversations: { id: string }[] };
  assert.ok(!bobList.conversations.some((c) => c.id === conv));
  const aliceList = (await (await json(alice, 'GET', '/conversations')).json()) as { conversations: { id: string; title: string }[] };
  assert.equal(aliceList.conversations.find((c) => c.id === conv)?.title, 'Tajna');
});

test('/chat sa tuđim razgovorom vraća 404 i ne upisuje ništa', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'A' });
  const before = rowsOf(conv).length;
  const r = await chatWithIds(bob, conv, 'upad');
  assert.ok(r.text.includes('"error":"not_found"'));
  assert.equal(rowsOf(conv).length, before);
});

test('brisanje razgovora briše i poruke (kaskadno)', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Za brisanje' });
  await chatWithIds(alice, conv, 'poruka za brisanje');
  assert.ok(rowsOf(conv).length > 0);
  assert.equal((await json(alice, 'DELETE', `/conversations/${conv}`)).status, 204);
  assert.equal(rowsOf(conv).length, 0);
  assert.equal((await json(alice, 'DELETE', `/conversations/${conv}`)).status, 404);
});

test('PUT je idempotentan: ponovljeni zahtjev ne pravi duplikat', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Jedan', pinned: true });
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Jedan', pinned: true });
  const count = accounts.database().prepare('SELECT COUNT(*) AS c FROM conversations WHERE id = ?').get(conv) as { c: number };
  assert.equal(Number(count.c), 1);
});

test('loši ID-jevi (nisu UUID v4) daju 400', async () => {
  assert.equal((await json(alice, 'GET', '/conversations/nije-uuid/messages')).status, 400);
  assert.equal((await json(alice, 'PUT', '/conversations/12345', { title: 'x' })).status, 400);
  const r = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(alice) },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'x' }], conversation_id: 'loš', user_message_id: randomUUID(), assistant_message_id: randomUUID() }),
  });
  assert.equal(r.status, 400);
});

test('/chat bez ID-jeva radi kao do sada i ne upisuje', async () => {
  const before = (accounts.database().prepare('SELECT COUNT(*) AS c FROM messages').get() as { c: number }).c;
  fake.setMode('chat-ok');
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(alice) },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'bez upisa' }] }),
  });
  assert.ok((await res.text()).includes('event: done'));
  const after = (accounts.database().prepare('SELECT COUNT(*) AS c FROM messages').get() as { c: number }).c;
  assert.equal(after, before);
});

test('sadržaj poruka se nikad ne pojavljuje u logu', async () => {
  const conv = randomUUID();
  const secret = 'TAJNA-PORUKA-XYZ-123';
  await chatWithIds(alice, conv, secret);
  assert.ok(logs.length > 0);
  assert.ok(logs.every((l) => !l.includes(secret)), 'sadržaj ne smije biti u logu');
});

test('lista i poruke vraćaju vlastite razgovore; poruke po vremenu', async () => {
  const conv = randomUUID();
  await json(alice, 'PUT', `/conversations/${conv}`, { title: 'Lista' });
  await chatWithIds(alice, conv, 'prva');
  const res = (await (await json(alice, 'GET', `/conversations/${conv}/messages`)).json()) as { messages: { role: string }[] };
  assert.deepEqual(res.messages.map((m) => m.role), ['user', 'assistant']);
  assert.equal(aliceId > 0, true);
});
