// Ispravka gubitka odgovora: regeneracija, prekid mreže (operacija u redu), novi odgovor upisan,
// pa ponovno slanje reda. Novi odgovor se ne smije izgubiti.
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

const TOKEN = 'r'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let accounts: AccountStore;
let token: string;

before(async () => {
  fake = await startFakeOllama();
  accounts = new AccountStore(':memory:');
  token = issueSession(accounts, accounts.createUser('regen@example.com', 'x', false)).token;
  const app = createApp({
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    accounts,
    history: new HistoryStore(accounts.database()),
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

const auth = { Authorization: '' };

function rows(conv: string): { id: string; role: string; content: string }[] {
  return accounts
    .database()
    .prepare('SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(conv) as { id: string; role: string; content: string }[];
}

test('regeneracija, prekid mreže, novi odgovor, ponovno slanje reda: novi odgovor ostaje', async () => {
  auth.Authorization = `Bearer ${token}`;
  const conv = randomUUID();
  const userId = randomUUID();
  const oldAsst = randomUUID();

  // 1) Prvi odgovor (stari) upisan kroz /chat.
  fake.setMode('chat-ok');
  await fetch(base + '/conversations/' + conv, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'R' }) });
  await fetch(base + '/chat', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'pitanje' }], conversation_id: conv, user_message_id: userId, assistant_message_id: oldAsst }),
  }).then((r) => r.text());
  assert.deepEqual(rows(conv).map((r) => r.role), ['user', 'assistant']);

  // 2) Regeneracija: operacija odsijecanja nastaje na telefonu (updated_at = T1), ali NE stiže (prekid mreže).
  const T1 = Date.now() + 1000;

  // 3) Novi odgovor: mreža se vraća, korisnik traži novi odgovor, server ga upisuje (created_at je poslije T1 u simulaciji).
  const newAsst = randomUUID();
  await new Promise((r) => setTimeout(r, 5));
  fake.setMode('chat-ok');
  await fetch(base + '/chat', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'pitanje' }], conversation_id: conv, user_message_id: userId, assistant_message_id: newAsst }),
  }).then((r) => r.text());
  // Novi odgovor mora biti poslije operacije: u simulaciji postavljamo created_at unaprijed.
  accounts.database().prepare('UPDATE messages SET created_at = ? WHERE id = ?').run(T1 + 500, newAsst);
  assert.ok(rows(conv).some((r) => r.id === newAsst));

  // 4) Mreža se vraća: red šalje staru operaciju (updated_at = T1). Novi odgovor NE smije nestati.
  const res = await fetch(base + `/conversations/${conv}/messages/${userId}`, {
    method: 'PUT',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: 'pitanje', truncate_after: true, updated_at: T1 }),
  });
  assert.equal(res.status, 200);
  const after = rows(conv);
  assert.ok(after.some((r) => r.id === newAsst), 'novi odgovor mora ostati');
  assert.ok(!after.some((r) => r.id === oldAsst), 'stari odgovor se mora obrisati');
});

test('ponovno slanje iste operacije je idempotentno', async () => {
  auth.Authorization = `Bearer ${token}`;
  const conv = randomUUID();
  const u = randomUUID();
  await fetch(base + `/conversations/${conv}`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'I' }) });
  await fetch(base + `/conversations/${conv}/messages`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ id: u, role: 'user', content: 'a', status: 'complete', created_at: 10 }] }),
  });
  const body = JSON.stringify({ content: 'b', truncate_after: false, updated_at: 500 });
  const first = await (await fetch(base + `/conversations/${conv}/messages/${u}`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body })).json();
  const second = await (await fetch(base + `/conversations/${conv}/messages/${u}`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body })).json();
  assert.equal((first as { stale: boolean }).stale, false);
  assert.equal((second as { stale: boolean }).stale, true, 'ista operacija drugi put je zastarjela (već primijenjena)');
});
