// Veliki rezultat alata stiže modelu skraćen (limit iz result-limit.ts), a mali ostaje isti.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import type { Tool } from './tools/registry.js';
import { RESULT_MAX_TOTAL_CHARS } from './tools/result-limit.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();
const TOKEN = 'r'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let bigResult: unknown = null;

// Lažni alat "calc" (model ga zove u režimu tools-calc) vraća rezultat koji podešava test.
const fakeCalc = (): Tool => ({
  name: 'calc',
  description: 'test',
  parameters: { type: 'object', properties: {}, required: [] },
  readOnly: true,
  requiresConfirmation: false,
  async run() {
    return { ok: true, result: bigResult };
  },
});

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools: [fakeCalc()],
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

// Šalje zahtjev sa alatom i vraća sadržaj poruke "tool" koju je model dobio.
async function toolMessageSeenByModel(): Promise<string> {
  fake.setMode('tools-calc');
  const before = fake.chatBodies.length;
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'Koliko je 17 puta 23?' }], tools: true, enabledTools: ['calc'] }),
  });
  await res.text();
  const second = fake.chatBodies[before + 1] as { messages: { role: string; content: string }[] } | undefined;
  const toolMsg = second?.messages.find((m) => m.role === 'tool');
  assert.ok(toolMsg, 'model mora dobiti poruku alata');
  return toolMsg.content;
}

test('veliki rezultat alata stiže modelu skraćen i označen', async () => {
  bigResult = { items: Array.from({ length: 60 }, (_, i) => ({ id: i, body: 'x'.repeat(800) })) };
  const content = await toolMessageSeenByModel();
  assert.ok(content.length <= RESULT_MAX_TOTAL_CHARS + 100, `poruka je prevelika: ${content.length}`);
  assert.match(content, /truncated/);
});

test('mali rezultat alata stiže modelu nepromijenjen', async () => {
  bigResult = { events: [{ title: 'Ručak' }], count: 1 };
  const content = await toolMessageSeenByModel();
  assert.ok(!content.includes('truncated'));
  assert.deepEqual(JSON.parse(content).result, bigResult);
});
