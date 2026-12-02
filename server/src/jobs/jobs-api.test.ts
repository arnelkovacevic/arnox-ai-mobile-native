// Poslovi odgovora kroz API: istek vremena (status posla i poruke), drugi odgovor u istom razgovoru (409),
// i vlasništvo nad poslom razgovora. Model je simuliran (chat-hang: pošalje početak pa čeka).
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
import { HistoryStore } from '../history/store.js';
import { startFakeOllama, type FakeOllama } from '../test/fake-ollama.js';

const TOKEN = 'k'.repeat(48);
let fake: FakeOllama;
let accounts: AccountStore;
let history: HistoryStore;
let server: Server;
let base: string;
let alice: string;
let bob: string;

async function start(jobTimeoutMs: number): Promise<void> {
  const app = createApp({
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    idleTimeoutMs: 60_000,
    jobTimeoutMs,
    accounts,
    history,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function auth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

// Pokreće odgovor koji visi posle prvog teksta. Vraća id posla i razgovor.
function json(token: string, method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(base + path, { method, headers: auth(token), body: body === undefined ? undefined : JSON.stringify(body) });
}

async function startHanging(token: string, conv: string): Promise<{ jobId: string; controller: AbortController }> {
  const controller = new AbortController();
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: auth(token),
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
  return { jobId, controller };
}

function messagesOf(conv: string): { role: string; status: string; content: string }[] {
  return accounts
    .database()
    .prepare('SELECT role, status, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv) as { role: string; status: string; content: string }[];
}

before(async () => {
  fake = await startFakeOllama();
  accounts = new AccountStore(':memory:');
  history = new HistoryStore(accounts.database());
  const aliceId = accounts.createUser('alice@example.com', 'x', false);
  const bobId = accounts.createUser('bob@example.com', 'x', false);
  alice = issueSession(accounts, aliceId).token;
  bob = issueSession(accounts, bobId).token;
});

after(async () => {
  await fake.close();
  accounts.close();
});

test('istek vremena: posao dobija status timeout, poruka status error, djelimičan tekst ostaje', async () => {
  await start(300);
  try {
    fake.setMode('chat-hang');
    const conv = randomUUID();
    await fetch(base + `/conversations/${conv}`, { method: 'PUT', headers: auth(alice), body: JSON.stringify({ title: 'Istek' }) });
    const { jobId } = await startHanging(alice, conv);
    await new Promise((r) => setTimeout(r, 700));
    const job = (await (await fetch(base + `/conversations/${conv}/job`, { headers: auth(alice) })).json()) as {
      job: { id: string; status: string } | null;
    };
    assert.equal(job.job?.id, jobId);
    assert.equal(job.job?.status, 'timeout');
    const asst = messagesOf(conv).find((m) => m.role === 'assistant');
    assert.ok(asst, 'poruka odgovora mora postojati');
    assert.equal(asst.status, 'error');
    assert.ok(asst.content.startsWith('Zdra'), 'djelimičan tekst je sačuvan');
    // Lista poruka prikazuje status posla (timeout), ne samo status u tabeli poruka.
    const listed = (await (await fetch(base + `/conversations/${conv}/messages`, { headers: auth(alice) })).json()) as {
      messages: { role: string; status: string }[];
    };
    assert.equal(listed.messages.find((m) => m.role === 'assistant')?.status, 'timeout');
  } finally {
    fake.setMode('ok');
    await stop();
  }
});

test('periodični upis: tekst je u historiji dok odgovor još radi', async () => {
  await start(60_000);
  try {
    fake.setMode('chat-hang');
    const conv = randomUUID();
    await fetch(base + `/conversations/${conv}`, { method: 'PUT', headers: auth(alice), body: JSON.stringify({ title: 'Upis' }) });
    const { jobId, controller } = await startHanging(alice, conv);
    // Upis se radi svakih 2 s: poslije toga sadržaj je u bazi, a posao još radi.
    await new Promise((r) => setTimeout(r, 2300));
    const asst = messagesOf(conv).find((m) => m.role === 'assistant');
    assert.ok(asst?.content.startsWith('Zdra'), 'djelimičan tekst je već u historiji');
    const job = (await (await fetch(base + `/conversations/${conv}/job`, { headers: auth(alice) })).json()) as { job: { status: string } };
    assert.equal(job.job.status, 'running');
    await json(alice, 'POST', '/chat/stop', { job_id: jobId });
    controller.abort();
  } finally {
    fake.setMode('ok');
    await stop();
  }
});

test('drugi odgovor u istom razgovoru dok prvi radi: 409 chat_busy; posao drugog razgovora nije blokiran', async () => {
  await start(60_000);
  try {
    fake.setMode('chat-hang');
    const conv = randomUUID();
    await fetch(base + `/conversations/${conv}`, { method: 'PUT', headers: auth(alice), body: JSON.stringify({ title: 'Zauzet' }) });
    const first = await startHanging(alice, conv);
    const second = await fetch(base + '/chat', {
      method: 'POST',
      headers: auth(alice),
      body: JSON.stringify({
        model: 'alfa:1b',
        messages: [{ role: 'user', content: 'Drugo' }],
        conversation_id: conv,
        user_message_id: randomUUID(),
        assistant_message_id: randomUUID(),
      }),
    });
    assert.equal(second.status, 409);
    assert.deepEqual(await second.json(), { error: 'chat_busy' });
    // Zaustavljanje prvog posla.
    const stopRes = await json(alice, 'POST', '/chat/stop', { job_id: first.jobId });
    assert.equal(stopRes.status, 200);
    first.controller.abort();
  } finally {
    fake.setMode('ok');
    await stop();
  }
});

test('posao razgovora: tuđ razgovor se ne otkriva (404), nevažeći id je 400', async () => {
  await start(60_000);
  try {
    const conv = randomUUID();
    await fetch(base + `/conversations/${conv}`, { method: 'PUT', headers: auth(alice), body: JSON.stringify({ title: 'Tajna' }) });
    assert.equal((await fetch(base + `/conversations/${conv}/job`, { headers: auth(bob) })).status, 404);
    assert.equal((await fetch(base + '/conversations/nije-uuid/job', { headers: auth(alice) })).status, 400);
    const none = (await (await fetch(base + `/conversations/${conv}/job`, { headers: auth(alice) })).json()) as { job: unknown };
    assert.equal(none.job, null);
  } finally {
    await stop();
  }
});
