// Sinhronizacija: batch poruka, izmjena sa odsijecanjem, promjene sa tombstone-om, izolacija i granice.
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
import { parseMessageBatch, parseMessageEdit } from '../app.js';
import { startFakeOllama, type FakeOllama } from '../test/fake-ollama.js';

const TOKEN = 's'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let accounts: AccountStore;
let logs: string[];
let alice: string;
let bob: string;

before(async () => {
  fake = await startFakeOllama();
  accounts = new AccountStore(':memory:');
  const history = new HistoryStore(accounts.database());
  alice = issueSession(accounts, accounts.createUser('a@example.com', 'x', false)).token;
  bob = issueSession(accounts, accounts.createUser('b@example.com', 'x', false)).token;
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

const call = (t: string, method: string, path: string, body?: unknown) =>
  fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const msg = (id: string, role: string, content: string, created_at: number, extra: Record<string, unknown> = {}) => ({
  id,
  role,
  content,
  status: 'complete',
  created_at,
  ...extra,
});

async function newConv(token: string, title = 'T'): Promise<string> {
  const id = randomUUID();
  await call(token, 'PUT', `/conversations/${id}`, { title });
  return id;
}

test('batch upsert je idempotentan; bez razgovora 409; tuđi razgovor 404', async () => {
  const conv = await newConv(alice);
  const batch = { messages: [msg(randomUUID(), 'user', 'prva', 100), msg(randomUUID(), 'assistant', 'druga', 200)] };
  assert.equal((await call(alice, 'POST', `/conversations/${conv}/messages`, batch)).status, 200);
  assert.equal((await call(alice, 'POST', `/conversations/${conv}/messages`, batch)).status, 200);
  const count = (accounts.database().prepare('SELECT COUNT(*) AS c FROM messages WHERE conversation_id = ?').get(conv) as { c: number }).c;
  assert.equal(Number(count), 2, 'ponovljeni upis ne pravi duplikat');
  const missing = await call(alice, 'POST', `/conversations/${randomUUID()}/messages`, batch);
  assert.equal(missing.status, 409);
  assert.deepEqual(await missing.json(), { error: 'conversation.not_found' });
  assert.equal((await call(bob, 'POST', `/conversations/${conv}/messages`, batch)).status, 404);
});

test('batch: loši oblik, više od 50 stavki i meta preko 4 KB daju 400', async () => {
  const conv = await newConv(alice);
  assert.equal((await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [] })).status, 400);
  const many = Array.from({ length: 51 }, (_, i) => msg(randomUUID(), 'user', `p${i}`, i));
  assert.equal((await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: many })).status, 400);
  const bigMeta = { messages: [msg(randomUUID(), 'assistant', 'x', 1, { meta: { blob: 'a'.repeat(5000) } })] };
  assert.equal((await call(alice, 'POST', `/conversations/${conv}/messages`, bigMeta)).status, 400);
  assert.equal(parseMessageBatch({ messages: [msg('nije-uuid', 'user', 'x', 1)] }), null);
});

test('izmjena sa truncate_after briše poruke poslije; bez njega ne briše', async () => {
  const conv = await newConv(alice);
  const u1 = randomUUID();
  const a1 = randomUUID();
  const u2 = randomUUID();
  await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [msg(u1, 'user', 'prvo', 10), msg(a1, 'assistant', 'odg', 20), msg(u2, 'user', 'drugo', 30)] });
  const keep = await call(alice, 'PUT', `/conversations/${conv}/messages/${u1}`, { content: 'izmijenjeno', truncate_after: false, updated_at: 50 });
  assert.deepEqual(await keep.json(), { deleted: 0, stale: false }, 'bez truncate_after ništa se ne briše');
  const left = (accounts.database().prepare('SELECT COUNT(*) AS c FROM messages WHERE conversation_id = ?').get(conv) as { c: number }).c;
  assert.equal(Number(left), 3, 'bez truncate_after ništa se ne briše');
  const cut = await call(alice, 'PUT', `/conversations/${conv}/messages/${u1}`, { content: 'prepisano', truncate_after: true, updated_at: 100 });
  assert.deepEqual(await cut.json(), { deleted: 2, stale: false });
  const after = (accounts.database().prepare('SELECT content FROM messages WHERE id = ?').get(u1) as { content: string }).content;
  assert.equal(after, 'prepisano');
  const rest = (accounts.database().prepare('SELECT COUNT(*) AS c FROM messages WHERE conversation_id = ?').get(conv) as { c: number }).c;
  assert.equal(Number(rest), 1);
});

test('izmjena tuđe poruke ili nepostojeće daje 404', async () => {
  const conv = await newConv(alice);
  const u = randomUUID();
  await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [msg(u, 'user', 'moje', 5)] });
  assert.equal((await call(bob, 'PUT', `/conversations/${conv}/messages/${u}`, { content: 'x', updated_at: 1 })).status, 404);
  assert.equal((await call(alice, 'PUT', `/conversations/${conv}/messages/${randomUUID()}`, { content: 'x', updated_at: 1 })).status, 404);
});

test('promjene: upserted i deleted (tombstone); korisnik B ne vidi promjene korisnika A', async () => {
  const before = 0;
  const c1 = await newConv(alice, 'Promjena');
  const c2 = await newConv(alice, 'Za brisanje');
  await call(alice, 'DELETE', `/conversations/${c2}`);
  const res = (await (await call(alice, 'GET', `/conversations/changes?since=${before}`)).json()) as { upserted: { id: string }[]; deleted: string[]; next: number | null };
  assert.ok(res.upserted.some((c) => c.id === c1));
  assert.ok(res.deleted.includes(c2));
  const bobRes = (await (await call(bob, 'GET', `/conversations/changes?since=${before}`)).json()) as { upserted: unknown[]; deleted: string[] };
  assert.equal(bobRes.upserted.length, 0);
  assert.equal(bobRes.deleted.length, 0);
});

test('promjene se stranicaju kursorom "next" i bez ponavljanja', async () => {
  const owner = issueSession(accounts, accounts.createUser('pag@example.com', 'x', false)).token;
  for (let i = 0; i < 5; i++) await newConv(owner, `P${i}`);
  const seen = new Set<string>();
  let since = 0;
  for (let page = 0; page < 10; page++) {
    const r = (await (await call(owner, 'GET', `/conversations/changes?since=${since}&limit=2`)).json()) as { upserted: { id: string }[]; next: number | null };
    for (const c of r.upserted) {
      assert.ok(!seen.has(c.id), 'isti razgovor ne smije doći dvaput');
      seen.add(c.id);
    }
    if (r.next === null) break;
    since = r.next;
  }
  assert.equal(seen.size, 5);
});

test('tijelo preko 1 MB daje 413', async () => {
  const conv = await newConv(alice);
  const big = 'a'.repeat(1_100_000);
  const res = await fetch(base + `/conversations/${conv}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${alice}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [msg(randomUUID(), 'user', big, 1)] }),
  });
  assert.equal(res.status, 413);
});

test('sadržaj poruka se nikad ne pojavljuje u logu', async () => {
  const conv = await newConv(alice);
  const secret = 'SINKRONIZOVANA-TAJNA-987';
  await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [msg(randomUUID(), 'user', secret, 1)] });
  assert.ok(logs.every((l) => !l.includes(secret)));
  assert.equal(parseMessageEdit({ content: 'x', truncate_after: 'da' }), null);
});

test('izmjena bez updated_at daje 400 (idempotencija po vremenu operacije)', async () => {
  const conv = await newConv(alice);
  const u = randomUUID();
  await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [msg(u, 'user', 'x', 5)] });
  assert.equal((await call(alice, 'PUT', `/conversations/${conv}/messages/${u}`, { content: 'y' })).status, 400);
});

test('stara operacija uređivanja ne prepisuje noviju izmjenu', async () => {
  const conv = await newConv(alice);
  const u = randomUUID();
  await call(alice, 'POST', `/conversations/${conv}/messages`, { messages: [msg(u, 'user', 'original', 5)] });
  await call(alice, 'PUT', `/conversations/${conv}/messages/${u}`, { content: 'novija', updated_at: 300 });
  const stale = await call(alice, 'PUT', `/conversations/${conv}/messages/${u}`, { content: 'starija', updated_at: 200 });
  assert.deepEqual(await stale.json(), { deleted: 0, stale: true });
  const content = (accounts.database().prepare('SELECT content FROM messages WHERE id = ?').get(u) as { content: string }).content;
  assert.equal(content, 'novija');
});
