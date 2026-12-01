// Test izolacije: korisnik B ne vidi, ne mijenja i ne briše podatke korisnika A (razgovori, promjene, prilozi,
// /chat, logovi). Lozinke se ne koriste (sesije se izdaju direktno); tokeni i sadržaj se ne ispisuju.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID, randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { HistoryStore } from './history/store.js';
import { issueSession } from './auth/session.js';
import { testAuth } from './test/auth-helper.js';

const A = testAuth();
// Korisnik B: nasumičan hash (nikad se ne prijavljuje lozinkom u testu i nigdje se ne ispisuje).
const B_ID = A.store.createUser(`b-${randomBytes(4).toString('hex')}@test.invalid`, randomBytes(16).toString('hex'), false);
const B = { userId: B_ID, token: issueSession(A.store, B_ID).token };

let server: Server;
let base: string;
let attachments: AttachmentStore;
let ollamaCalls = 0;
const logLines: string[] = [];

before(async () => {
  attachments = new AttachmentStore(':memory:');
  const history = new HistoryStore(A.store.database());
  // Ollama mock: brojimo pozive (ne smije biti poziva za tuđi razgovor).
  const ollama = createOllamaClient('http://127.0.0.1:1', 300);
  const countingOllama = { ...ollama, chat: async (...args: unknown[]) => { ollamaCalls++; return (ollama.chat as (...a: unknown[]) => unknown)(...args); } } as typeof ollama;
  const app = createApp({
    accounts: A.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'i'.repeat(48) }) },
    ollama: countingOllama,
    log: (line) => logLines.push(line),
    attachments,
    history,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await seedA();
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  attachments.close();
});

function req(method: string, path: string, token: string, body?: unknown): Promise<Response> {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function msg(id: string, content: string, createdAt: number, attachmentIds?: number[]) {
  return { id, role: 'user', content, status: 'complete', model: null, meta: null, created_at: createdAt, ...(attachmentIds ? { attachment_ids: attachmentIds } : {}) };
}

// Podaci korisnika A: razgovor sa porukom i prilogom.
const convA = randomUUID();
const msgA = randomUUID();
const attA = attachments.insert(
  { ownerId: A.userId, kind: 'pdf', name: 'tajni.pdf', size: 1, units: 1, summary: {} },
  [{ locator: 'str. 1', text: 'jedinstvenarijecakojapostojisamokodA' }],
  []
);

async function seedA(): Promise<void> {
  assert.equal((await req('PUT', `/conversations/${convA}`, A.token, { title: 'Tajna A' })).status < 300, true);
  const t0 = Date.now() - 60_000;
  assert.equal((await req('POST', `/conversations/${convA}/messages`, A.token, { messages: [msg(msgA, 'privatna poruka A', t0, [attA])] })).status, 200);
}

test('razgovori: B ne vidi razgovor A i dobija 404 na svaku rutu za njega', async () => {
  const list = (await (await req('GET', '/conversations', B.token)).json()) as { conversations: { id: string }[] };
  assert.equal(list.conversations.some((c) => c.id === convA), false);
  assert.equal((await req('GET', `/conversations/${convA}/messages`, B.token)).status, 404);
  assert.equal((await req('PUT', `/conversations/${convA}`, B.token, { title: 'ukradeno' })).status, 404);
  assert.equal((await req('DELETE', `/conversations/${convA}`, B.token)).status, 404);
  assert.equal((await req('PUT', `/conversations/${convA}/messages/${msgA}`, B.token, { content: 'izmijenjeno', truncate_after: false, updated_at: Date.now() })).status, 404);
  assert.equal((await req('POST', `/conversations/${convA}/messages`, B.token, { messages: [msg(randomUUID(), 'upis B', Date.now())] })).status, 404);
  // Sadržaj poruke A nepromijenjen (provjera u bazi, bez ispisa).
  const row = A.store.database().prepare('SELECT content FROM messages WHERE id = ?').get(msgA) as { content: string };
  assert.equal(row.content, 'privatna poruka A');
});

test('/chat sa razgovorom A: 404, bez upisa korisničke poruke i bez poziva modela', async () => {
  const before = ollamaCalls;
  const userMsg = randomUUID();
  const res = await req('POST', '/chat', B.token, {
    model: 'alfa:1b',
    messages: [{ role: 'user', content: 'upad' }],
    conversation_id: convA,
    user_message_id: userMsg,
    assistant_message_id: randomUUID(),
  });
  assert.equal(res.status, 404);
  assert.equal(ollamaCalls, before);
  const row = A.store.database().prepare('SELECT COUNT(*) c FROM messages WHERE id = ?').get(userMsg) as { c: number };
  assert.equal(Number(row.c), 0);
});

test('promjene: B ne dobija ni upserted ni deleted stavke za A', async () => {
  // A briše drugi razgovor (tombstone). B mora dobiti samo svoje promjene.
  const convDel = randomUUID();
  await req('PUT', `/conversations/${convDel}`, A.token, { title: 'Za brisanje' });
  await req('DELETE', `/conversations/${convDel}`, A.token);
  const changes = (await (await req('GET', '/conversations/changes?since=0&limit=100', B.token)).json()) as { upserted: { id: string }[]; deleted: string[] };
  assert.equal(changes.upserted.some((c) => c.id === convA), false);
  assert.equal(changes.deleted.includes(convDel), false);
  assert.equal(changes.deleted.includes(convA), false);
});

test('prilozi: B ne dohvata, ne pretražuje i ne čita priloge A', async () => {
  assert.equal((await req('DELETE', `/attachments/${attA}`, B.token)).status, 404);
  // Pretraga kroz zadane priloge (tuđi id) i bez id-ja: prazan rezultat, bez sadržaja.
  const hitsB = attachments.search(B.userId, [attA], 'jedinstvenarijecakojapostojisamokodA', 5);
  assert.equal(hitsB.length, 0);
  assert.equal(attachments.describe(B.userId, attA), null);
  assert.deepEqual(attachments.readUnits(B.userId, attA, '', 1, 10, 10), []);
  // Prilog A ostaje netaknut.
  assert.notEqual(attachments.describe(A.userId, attA), null);
});

test('prilozi u /chat zahtjevu B sa prilogom A: 404 za cijeli zahtjev', async () => {
  const res = await req('POST', '/chat', B.token, {
    model: 'alfa:1b',
    messages: [{ role: 'user', content: 'x' }],
    attachment_ids: [attA],
    conversation_id: randomUUID(),
    user_message_id: randomUUID(),
    assistant_message_id: randomUUID(),
  });
  assert.equal(res.status, 404);
});

test('logovi: sadržaj poruka, priloga i tokena se ne pojavljuje u dnevniku', () => {
  const all = logLines.join('\n');
  assert.equal(all.includes('privatna poruka A'), false);
  assert.equal(all.includes('jedinstvenarijecakojapostojisamokodA'), false);
  assert.equal(all.includes(A.token), false);
  assert.equal(all.includes(B.token), false);
});
