// Statusna linija u toku chata: događaji "status" (samo kategorija), redoslijed i to da se naziv alata ne pojavljuje.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { ConfirmRegistry } from './tools/confirm.js';
import { startFakeOllama, type FakeOllama, type FakeMode } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
import { defaultTools, type Tool } from './tools/registry.js';

const AUTH = testAuth();
const TOKEN = 'e'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;

function setMode(mode: FakeMode): void {
  fake.setMode(mode);
}

function parseEvents(text: string): { event: string; data: Record<string, unknown> }[] {
  return text
    .split('\n\n')
    .filter((b) => b.trim() && !b.startsWith(':'))
    .map((block) => {
      const ev = /^event: (.*)$/m.exec(block)?.[1] ?? '';
      const data = /^data: (.*)$/m.exec(block)?.[1] ?? '{}';
      return { event: ev, data: JSON.parse(data) as Record<string, unknown> };
    });
}

// Lažna pretraga weba: vraća prazan rezultat, bez mreže. Ime je web_search (kategorija "web").
const fakeWebSearch: Tool = {
  name: 'web_search',
  description: 'Lažna pretraga za testove.',
  parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  readOnly: true,
  requiresConfirmation: false,
  run: async () => ({ ok: true, result: { items: [] } }),
};

async function chat(model: string): Promise<{ events: { event: string; data: Record<string, unknown> }[]; raw: string }> {
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Koliko je 17 * 23?' }], tools: true }),
  });
  const raw = await res.text();
  return { events: parseEvents(raw), raw };
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function start(tools: Tool[]): Promise<void> {
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools,
    confirms: new ConfirmRegistry(),
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

before(async () => {
  fake = await startFakeOllama();
});

after(async () => {
  await fake.close();
});

test('status: razmišljanje, zatim alat (kategorija), pa ponovo razmišljanje prije teksta', async () => {
  setMode('tools-calc');
  await start(defaultTools);
  const { events } = await chat('alfa:1b');
  await stop();
  const statuses = events.filter((e) => e.event === 'status').map((e) => e.data);
  assert.deepEqual(statuses, [
    { type: 'status', kind: 'thinking' },
    { type: 'status', kind: 'tool', category: 'generic' },
    { type: 'status', kind: 'thinking' },
  ]);
  // Status dolazi prije teksta odgovora.
  const firstToken = events.findIndex((e) => e.event === 'token');
  const lastStatus = events.map((e) => e.event).lastIndexOf('status');
  assert.ok(lastStatus < firstToken);
});

test('status: svaki događaj ima samo type, kind i category; naziv alata, argumenti i rezultat se ne pojavljuju', async () => {
  setMode('tools-calc');
  await start(defaultTools);
  const { events, raw } = await chat('alfa:1b');
  for (const e of events.filter((x) => x.event === 'status')) {
    const keys = Object.keys(e.data).sort();
    assert.ok(keys.join(',') === 'kind,type' || keys.join(',') === 'category,kind,type', keys.join(','));
  }
  await stop();
  const statusBlocks = raw.split('\n\n').filter((b) => b.startsWith('event: status'));
  for (const block of statusBlocks) {
    assert.equal(block.includes('calc'), false, 'naziv alata nije u statusu');
    assert.equal(block.includes('17'), false, 'argumenti nisu u statusu');
    assert.equal(block.includes('391'), false, 'rezultat nije u statusu');
  }
});

test('status: web pretraga daje tačno jedan status alata (nije dupliran)', async () => {
  setMode('tools-web-cited');
  await start([fakeWebSearch]);
  const { events } = await chat('alfa:1b');
  await stop();
  const toolStatuses = events.filter((e) => e.event === 'status' && e.data.kind === 'tool');
  assert.equal(toolStatuses.length, 1);
  assert.equal(toolStatuses[0].data.category, 'web');
});
