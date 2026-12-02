// Provjera web odgovora na aktuelna pitanja: bez izvora nema odgovora iz pamćenja, a izmišljeni citati se označavaju.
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
import { WEB_CITATION_WARNING, WEB_NOT_VERIFIED_TEXT, WEB_NO_SEARCH_WARNING } from './tools/web-note.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
import type { FakeMode } from './test/fake-ollama.js';

const AUTH = testAuth();
const TOKEN = 'h'.repeat(48);
const CURRENT = 'Koje su vijesti iz BiH danas?';

let fake: FakeOllama;
let server: Server;
let base: string;
let hits: SearchHit[] = [];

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
    return hits;
  },
};
const ONE_HIT: SearchHit[] = [{ title: 'Vijest', url: 'https://r.example/x', domain: 'r.example', snippet: 'izvod' }];

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    // Bez potvrde (requiresConfirmation: false) da test ide direktno kroz tok odgovora.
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

// Šalje zahtjev i vraća tekst odgovora (SSE) i zbir svih token događaja.
async function ask(body: Record<string, unknown>, mode: FakeMode, content = CURRENT): Promise<{ sse: string; tokens: string; done: Record<string, unknown> }> {
  fake.setMode(mode);
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content }], ...body }),
  });
  const sse = await res.text();
  const tokens = [...sse.matchAll(/event: token\ndata: (\{.*\})/g)].map((m) => (JSON.parse(m[1]) as { text: string }).text).join('');
  const doneMatch = /event: done\ndata: (\{.*\})/.exec(sse);
  return { sse, tokens, done: doneMatch ? (JSON.parse(doneMatch[1]) as Record<string, unknown>) : {} };
}

test('aktuelno pitanje bez alata: model se ne zove, odgovor kaže da nije provjereno, bez citata', async () => {
  const before = fake.chatBodies.length;
  const r = await ask({}, 'tools-web-cited');
  assert.equal(fake.chatBodies.length, before, 'bez alata model se ne zove');
  assert.equal(r.tokens, WEB_NOT_VERIFIED_TEXT);
  assert.ok(!/\[\d+\]/.test(r.tokens));
  assert.equal(r.done.web_check, 'not_verified');
});

test('aktuelno pitanje, web uključen, pretraga bez rezultata: odgovor iz pamćenja se ne prikazuje', async () => {
  hits = [];
  const r = await ask({ tools: true, enabledTools: ['web_search'] }, 'tools-web-cited');
  assert.equal(r.tokens, WEB_NOT_VERIFIED_TEXT, 'model je rekao "[1]", ali se to ne sme prikazati');
  assert.ok(!r.tokens.includes('Inter je pobijedio'));
  assert.equal(r.done.web_check, 'not_verified');
});

test('izmišljen citat [3] uz jedan izvor: odgovor se označava kao neispravan', async () => {
  hits = ONE_HIT;
  const r = await ask({ tools: true, enabledTools: ['web_search'] }, 'tools-web-bad-cite');
  assert.ok(r.tokens.includes('Inter je pobijedio 2:1 [3].'), 'odgovor ostaje, ali je označen');
  assert.ok(r.tokens.endsWith(WEB_CITATION_WARNING));
  assert.equal(r.done.web_check, 'invalid');
});

test('ispravan citat [1] uz izvor iz pretrage: bez oznake i bez odbijanja', async () => {
  hits = ONE_HIT;
  const r = await ask({ tools: true, enabledTools: ['web_search'] }, 'tools-web-cited');
  assert.ok(r.tokens.includes('Inter je pobijedio 2:1 [1].'));
  assert.ok(!r.tokens.includes(WEB_CITATION_WARNING));
  assert.equal(r.done.web_check, 'cited');
});

test('tvrdnja "pretražio sam web" bez poziva alata: odgovor se označava', async () => {
  // Pitanje nije aktuelno (adresa), pa se odgovor prikazuje, ali tvrdnja o pretrazi se označava.
  const r = await ask({}, 'claims-search', 'Nađi mi adresu Esselunge u Sarezzu');
  assert.ok(r.tokens.includes('Pretražio sam web'));
  assert.ok(r.tokens.endsWith(WEB_NO_SEARCH_WARNING));
  assert.equal(r.done.web_check, 'claimed_unverified');
});
