// Skraćivanje istorije u HTTP toku: događaj context_trimmed samo kad se nešto izbaci.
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

const TOKEN = 'j'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;

before(async () => {
  fake = await startFakeOllama();
  fake.setMode('chat-ok');
  const app = createApp({ accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    historyTokenBudget: 2500,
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

async function send(messages: { role: string; content: string }[]): Promise<string> {
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages }),
  });
  return res.text();
}

test('dug razgovor: context_trimmed s brojem izbačenih, prije tokena', async () => {
  const messages = Array.from({ length: 40 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: `poruka ${i} ` + 'x'.repeat(300),
  }));
  fake.chatBodies.length = 0;
  const text = await send(messages);
  const names = [...text.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]);
  assert.ok(names.indexOf('context_trimmed') >= 0, names.join(','));
  assert.ok(names.indexOf('context_trimmed') < names.indexOf('token'));
  const dropped = JSON.parse(/event: context_trimmed\ndata: (.*)/.exec(text)![1]).dropped as number;
  const body = fake.chatBodies[0] as { messages: { content: string }[] };
  // +2: uputa za oblik odgovora i pravilo o jeziku odgovora su sistemske poruke.
  assert.equal(body.messages.length, 40 - dropped + 2);
  assert.equal(body.messages.at(-1)?.content, messages[39].content);
});

test('kratak razgovor: nema događaja context_trimmed', async () => {
  fake.chatBodies.length = 0;
  const text = await send([
    { role: 'user', content: 'Zdravo' },
    { role: 'assistant', content: 'Bok' },
    { role: 'user', content: 'Kako si?' },
  ]);
  assert.equal(text.includes('event: context_trimmed'), false);
  // +2: uputa za oblik odgovora i pravilo o jeziku odgovora su sistemske poruke.
  assert.equal((fake.chatBodies[0] as { messages: unknown[] }).messages.length, 5);
});
