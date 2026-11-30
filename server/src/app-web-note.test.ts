// Pretraga na webu: uputa sa datumom i pravilima, brojevi izvora za model, i provjera odgovora.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { defaultTools, type Tool } from './tools/registry.js';
import { startFakeOllama, type FakeOllama, type FakeMode } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'h'.repeat(48);
// Sat: 29. novembar 2026. u 23:30 UTC je već 30. novembar u Rimu (ponedjeljak).
const FIXED_NOW = new Date('2026-11-29T23:30:00Z');

let fake: FakeOllama;
let server: Server;
let base: string;

// Stub alat web_search: bez potvrde, vraća jedan izvor (da ne ide na mrežu).
const webStub: Tool = {
  name: 'web_search',
  description: 'test',
  parameters: { type: 'object', properties: {}, required: [] },
  readOnly: true,
  requiresConfirmation: false,
  run: () => ({
    ok: true,
    result: { results: [{ title: 'Inter 2:1', url: 'https://a.example/x', snippet: 'Inter je pobijedio.' }] },
    sources: [{ title: 'Inter 2:1', url: 'https://a.example/x', domain: 'a.example' }],
  }),
};

async function start(tools: Tool[]): Promise<void> {
  const app = createApp({ accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools,
    now: () => FIXED_NOW,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

// Čita cijeli tok i vraća tekst događaja.
async function run(enabledTools: string[], mode: FakeMode): Promise<string> {
  fake.setMode(mode);
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'Ko je pobijedio?' }], tools: true, enabledTools }),
  });
  return res.text();
}

function doneMeta(text: string): Record<string, unknown> {
  const m = /event: done\ndata: (.*)/.exec(text);
  assert.ok(m, 'done događaj mora postojati');
  return JSON.parse(m[1]) as Record<string, unknown>;
}

before(async () => {
  fake = await startFakeOllama();
});
after(async () => {
  await fake.close();
});

test('uputa sa današnjim datumom (Europe/Rome) i pravilima stiže kad je pretraga uključena', async () => {
  await start([...defaultTools, webStub]);
  try {
    fake.chatBodies.length = 0;
    await run(['web_search'], 'tools-web-cited');
    const first = fake.chatBodies[0] as { messages: { role: string; content: string }[] };
    const note = first.messages.find((m) => m.role === 'system' && m.content.includes('Pretraga na webu'));
    assert.ok(note, 'uputa o pretrazi mora biti u sistemskoj poruci');
    assert.ok(note.content.includes('Danas je ponedjeljak, 2026-11-30'), note.content);
    assert.ok(note.content.includes('ISKLJUČIVO'));
    assert.ok(note.content.includes('[1]'));
    assert.ok(note.content.includes('Nisam pronašao potvrdu u izvorima.'));
  } finally {
    await stop();
  }
});

test('kad pretraga nije uključena, uputa o pretrazi se ne šalje', async () => {
  await start([...defaultTools, webStub]);
  try {
    fake.chatBodies.length = 0;
    await run(['calc'], 'tools-calc');
    const first = fake.chatBodies[0] as { messages: { role: string; content: string }[] };
    assert.equal(first.messages.some((m) => m.content.includes('Pretraga na webu')), false);
    assert.equal(first.messages.some((m) => m.content.includes('2026-11-30')), false);
  } finally {
    await stop();
  }
});

test('izvori su numerisani i model dobija iste brojeve u rezultatu alata', async () => {
  await start([...defaultTools, webStub]);
  try {
    fake.chatBodies.length = 0;
    const text = await run(['web_search'], 'tools-web-cited');
    const second = fake.chatBodies[1] as { messages: { role: string; content: string }[] };
    const toolMsg = second.messages.find((m) => m.role === 'tool');
    assert.ok(toolMsg, 'rezultat alata mora stići modelu');
    assert.ok(toolMsg.content.includes('"sources":[{"n":1'), toolMsg.content);
    const sources = /event: sources\ndata: (.*)/.exec(text);
    assert.ok(sources);
    assert.equal((JSON.parse(sources[1]) as { items: { n: number }[] }).items[0].n, 1);
  } finally {
    await stop();
  }
});

test('provjera odgovora: bez citata je "uncited", sa citatom ili priznanjem "cited"', async () => {
  await start([...defaultTools, webStub]);
  try {
    assert.equal(doneMeta(await run(['web_search'], 'tools-web-uncited')).web_check, 'uncited');
    assert.equal(doneMeta(await run(['web_search'], 'tools-web-cited')).web_check, 'cited');
    assert.equal(doneMeta(await run(['web_search'], 'tools-web-none')).web_check, 'cited');
  } finally {
    await stop();
  }
});

test('bez pretrage nema oznake provjere odgovora', async () => {
  await start([...defaultTools, webStub]);
  try {
    const text = await run(['calc'], 'tools-calc');
    assert.equal('web_check' in doneMeta(text), false);
  } finally {
    await stop();
  }
});
