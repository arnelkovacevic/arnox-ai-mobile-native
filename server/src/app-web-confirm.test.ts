// Pretraga na webu bez odobrenja nikad ne šalje zahtjev: pri odbijanju alat se uopšte ne izvršava.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { ConfirmRegistry } from './tools/confirm.js';
import { createWebSearchTool } from './tools/web-search.js';
import type { SearchProvider } from './tools/search.js';
import type { NetDeps } from './tools/web-fetch.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'g'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let confirms: ConfirmRegistry;
let netCalls = 0;
let providerCalls = 0;

// Lažna mreža i pretraživač: brojimo pozive. Ako se potvrda odbije, ni jedan se ne sme dogoditi.
const net: NetDeps = {
  async resolve() {
    netCalls += 1;
    return ['93.184.216.34'];
  },
  async send() {
    netCalls += 1;
    return { status: 200, contentType: 'text/html', body: Buffer.from('<title>x</title>') };
  },
};
const provider: SearchProvider = {
  name: 'fake',
  async search() {
    providerCalls += 1;
    return [];
  },
};

before(async () => {
  fake = await startFakeOllama();
  fake.setMode('tools-confirm');
  confirms = new ConfirmRegistry();
  const app = createApp({ accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    // Model u "tools-confirm" modu poziva alat "danger"; ovdje je to web_search sa istim ponašanjem.
    tools: [{ ...createWebSearchTool({ net, provider, log: () => {} }), name: 'danger' }],
    confirms,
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

test('odbijena potvrda: web alat se ne izvršava i nijedan zahtjev ne odlazi', async () => {
  netCalls = 0;
  providerCalls = 0;
  const reader = (
    await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'x' }], tools: true, enabledTools: ['danger'] }),
    })
  ).body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  let id = '';
  while (!id) {
    const { value, done } = await reader.read();
    if (done) break;
    text += dec.decode(value);
    const m = /event: confirm_required\ndata: (\{.*\})/.exec(text);
    if (m) id = (JSON.parse(m[1]) as { id: string }).id;
  }
  assert.ok(id, 'potvrda mora stići prije izvršenja');
  assert.equal(netCalls, 0, 'prije odluke nema zahtjeva');
  await fetch(base + '/tool/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ id, approve: false }),
  });
  for (;;) {
    const { done } = await reader.read();
    if (done) break;
  }
  assert.equal(netCalls, 0, 'odbijeno: nema zahtjeva prema mreži');
  assert.equal(providerCalls, 0, 'odbijeno: pretraživač se ne poziva');
});
