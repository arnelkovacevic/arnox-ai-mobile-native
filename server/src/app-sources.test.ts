// Izvori alata: server šalje događaj "sources" posle rezultata alata, numerisan kroz cijeli odgovor.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import type { Tool } from './tools/registry.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'e'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;

// Lažni alat sa imenom "calc" (model u testu uvijek zove calc) koji vraća dva izvora.
const sourceTool: Tool = {
  name: 'calc',
  description: 'test',
  parameters: { type: 'object', properties: {}, required: [] },
  readOnly: true,
  requiresConfirmation: false,
  run: () => ({
    ok: true,
    result: { results: [{ title: 'A' }] },
    sources: [
      { title: 'Prvi', url: 'https://one.example/a', domain: 'one.example' },
      { title: 'Drugi', url: 'https://two.example/b', domain: 'two.example' },
    ],
  }),
};

before(async () => {
  fake = await startFakeOllama();
  fake.setMode('tools-calc');
  const app = createApp({ accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools: [sourceTool],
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

test('sources događaj stiže posle tool_result i izvori su numerisani od 1', async () => {
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'x' }], tools: true, enabledTools: ['calc'] }),
  });
  const text = await res.text();
  const names = [...text.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]);
  const resultAt = names.indexOf('tool_result');
  const sourcesAt = names.indexOf('sources');
  assert.ok(resultAt >= 0 && sourcesAt > resultAt, `redoslijed: ${names.join(',')}`);
  const data = JSON.parse(/event: sources\ndata: (.*)/.exec(text)![1]) as { items: { n: number; url: string; domain: string }[] };
  assert.deepEqual(
    data.items.map((i) => [i.n, i.domain]),
    [[1, 'one.example'], [2, 'two.example']]
  );
});
