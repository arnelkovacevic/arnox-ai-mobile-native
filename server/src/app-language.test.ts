// Jezik odgovora: uputa o jeziku stoji tik pred poslednju poruku korisnika i navodi jezik te poruke.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();
const TOKEN = 'l'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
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

test('uputa o jeziku stoji tik pred poslednju poruku i navodi italijanski', async () => {
  fake.setMode('ok');
  const before = fake.chatBodies.length;
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({
      model: 'alfa:1b',
      messages: [
        { role: 'user', content: 'Ciao, come stai?' },
        { role: 'assistant', content: 'Bene, grazie.' },
        { role: 'user', content: 'Puoi aiutarmi con la pizza? Cosa mi consigli?' },
      ],
    }),
  });
  await res.text();
  const msgs = (fake.chatBodies[before] as { messages: { role: string; content: string }[] }).messages;
  const last = msgs.length - 1;
  assert.equal(msgs[last].role, 'user');
  assert.equal(msgs[last - 1].role, 'system');
  assert.match(msgs[last - 1].content, /Italian only/);
});
