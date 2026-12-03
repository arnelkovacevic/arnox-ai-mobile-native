// Pretraga prije modela: na "Uvijek" aktuelno pitanje ide na web bez poziva modela, a na "Pitaj" sve ostaje kao prije.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { createWebSearchTool } from './tools/web-search.js';
import type { SearchHit, SearchProvider } from './tools/search.js';
import type { NetDeps } from './tools/web-fetch.js';
import type { ToolSettingsStore, WebAccess } from './tools/settings.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
import type { FakeMode } from './test/fake-ollama.js';

const AUTH = testAuth();
const TOKEN = 'h'.repeat(48);
const CURRENT = 'Koje su vijesti iz BiH danas?';
const NOT_CURRENT = 'Napiši kratku pjesmu o moru';

let fake: FakeOllama;
let server: Server;
let base: string;
// Dozvola za web se mijenja po testu (simulira postavku korisnika).
let webAccess: WebAccess = 'always';
const ONE_HIT: SearchHit[] = [{ title: 'Vijest', url: 'https://r.example/x', domain: 'r.example', snippet: 'izvod' }];

const net: NetDeps = {
  async resolve() {
    return ['93.184.216.34'];
  },
  async send() {
    throw new Error('ne bi se smjelo pozvati');
  },
};
const provider: SearchProvider = {
  name: 'fake',
  async search() {
    return ONE_HIT;
  },
};
// Minimalna zamjena za postavke alata: samo web_access se čita u toku odgovora.
const settingsStub = {
  get: () => ({ web_access: webAccess, web_use: 'auto', now_enabled: true, calc_enabled: true, attachments_enabled: false }),
} as unknown as ToolSettingsStore;

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    toolSettings: settingsStub,
    // Bez potvrde da test ide direktno kroz tok odgovora.
    tools: [{ ...createWebSearchTool({ net, provider, log: () => {} }), requiresConfirmation: false }],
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

// Šalje zahtjev i vraća SSE tekst, nazive pozvanih alata i broj poziva modelu u ovom odgovoru.
async function ask(content: string, mode: FakeMode, access: WebAccess): Promise<{ sse: string; toolCalls: string[]; modelCalls: number; firstBodyHasTool: boolean; done: Record<string, unknown> }> {
  fake.setMode(mode);
  webAccess = access;
  const before = fake.chatBodies.length;
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', tools: true, messages: [{ role: 'user', content }] }),
  });
  const sse = await res.text();
  const toolCalls = [...sse.matchAll(/event: tool_call\ndata: (\{.*\})/g)].map((m) => (JSON.parse(m[1]) as { name: string }).name);
  const doneMatch = /event: done\ndata: (\{.*\})/.exec(sse);
  const newBodies = fake.chatBodies.slice(before) as { messages: { role: string }[] }[];
  const firstBody = newBodies[0];
  return {
    sse,
    toolCalls,
    modelCalls: newBodies.length,
    firstBodyHasTool: firstBody ? firstBody.messages.some((m) => m.role === 'tool') : false,
    done: doneMatch ? (JSON.parse(doneMatch[1]) as Record<string, unknown>) : {},
  };
}

test('Uvijek + aktuelno pitanje: pretraga ide prije modela, model dobija izvore u prvom krugu', async () => {
  const r = await ask(CURRENT, 'tools-web-cited', 'always');
  assert.deepEqual(r.toolCalls, ['web_search']);
  assert.equal(r.firstBodyHasTool, true, 'prvi poziv modelu mora već imati rezultat alata');
  assert.equal(r.done.web_check, 'cited');
});

test('Uvijek + pitanje bez aktuelnog sadržaja: nema automatske pretrage', async () => {
  const r = await ask(NOT_CURRENT, 'ok', 'always');
  assert.deepEqual(r.toolCalls, []);
  assert.equal(r.firstBodyHasTool, false);
});

test('Pitaj + aktuelno pitanje: nema automatske pretrage, model odlučuje sam', async () => {
  const r = await ask(CURRENT, 'tools-web-cited', 'ask');
  assert.deepEqual(r.toolCalls, ['web_search'], 'model poziva alat sam, kao i prije');
  assert.equal(r.firstBodyHasTool, false, 'prvi poziv modelu nema rezultat alata');
  assert.equal(r.modelCalls, 2, 'model se zove dva puta: prije i poslije alata');
});
