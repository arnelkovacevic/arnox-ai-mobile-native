// Rutiranje modela: cloud model (prefiks "openrouter:") ide na cloud klijent, lokalni na Ollamu,
// a /models dodaje cloud modele samo kad postoji ključ. Bez stvarne mreže (lažni klijenti).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig, type ServerConfig } from './config.js';
import { createOllamaClient, type OllamaChatRequest } from './ollama.js';
import type { CloudClient } from './openrouter.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const TOKEN = 'd'.repeat(48);
const CLOUD_ID = 'openrouter:nvidia/nemo-test:free';

let fake: FakeOllama;
let server: Server;
let base: string;
let cloudCalls: string[];

function config(env: Record<string, string> = {}): ServerConfig {
  return loadConfig({ SERVER_TOKEN: TOKEN, ...env });
}

// Lažni cloud klijent: bilježi model i vraća fiksni odgovor (bez mreže).
function fakeCloud(): CloudClient {
  return {
    async chatStream(body: OllamaChatRequest) {
      cloudCalls.push(body.model);
      return (async function* () {
        yield { message: { content: 'Oblak' } };
        yield { done: true, done_reason: 'stop' };
      })();
    },
  };
}

async function start(cfg: ServerConfig, cloud?: CloudClient): Promise<void> {
  const app = createApp({
    accounts: AUTH.store,
    config: cfg,
    ollama: createOllamaClient(fake.url, 2000),
    cloud,
    log: () => {},
    heartbeatMs: 60_000,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

before(async () => {
  fake = await startFakeOllama();
});
after(async () => {
  await fake.close();
});

test('GET /models: cloud modeli se dodaju samo kad postoji ključ, sa provajderom', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  const cfg = config({ OPENROUTER_MODELS: 'nvidia/nemo-test:free' });
  await start(cfg, fakeCloud());
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { models: { name: string; provider: string }[] };
    const cloud = body.models.filter((m) => m.provider === 'openrouter');
    assert.deepEqual(cloud.map((m) => m.name), [CLOUD_ID]);
    assert.ok(body.models.some((m) => m.provider === 'ollama'), 'lokalni modeli ostaju');
  } finally {
    await stop();
  }
});

test('GET /models bez ključa: nema cloud modela', async () => {
  fake.setMode('chat-ok');
  await start(config({ OPENROUTER_MODELS: 'nvidia/nemo-test:free' }));
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    const body = (await res.json()) as { models: { provider: string }[] };
    assert.equal(body.models.filter((m) => m.provider === 'openrouter').length, 0);
  } finally {
    await stop();
  }
});

test('POST /chat sa cloud modelom ide na cloud klijent, a ne na Ollamu', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  await start(config({ OPENROUTER_MODELS: 'nvidia/nemo-test:free' }), fakeCloud());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ model: CLOUD_ID, messages: [{ role: 'user', content: 'zdravo' }] }),
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('Oblak'), 'odgovor dolazi iz cloud klijenta');
    assert.ok(!text.includes('Zdravo'), 'odgovor nije iz Ollame');
    assert.deepEqual(cloudCalls, [CLOUD_ID]);
  } finally {
    await stop();
  }
});

test('POST /chat sa cloud modelom i uključenim alatima: ne provjerava Ollamu, odgovara preko clouda', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  await start(config({ OPENROUTER_MODELS: 'nvidia/nemo-test:free' }), fakeCloud());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ model: CLOUD_ID, tools: true, messages: [{ role: 'user', content: 'zdravo' }] }),
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('Oblak'));
    assert.deepEqual(cloudCalls, [CLOUD_ID]);
  } finally {
    await stop();
  }
});

test('POST /chat sa cloud modelom bez ključa: nema odgovora i nema poziva Ollame', async () => {
  fake.setMode('chat-ok');
  await start(config({ OPENROUTER_MODELS: 'nvidia/nemo-test:free' }));
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ model: CLOUD_ID, messages: [{ role: 'user', content: 'zdravo' }] }),
    });
    const text = await res.text();
    assert.ok(!text.includes('Zdravo'), 'cloud model ne sme da padne na Ollamu');
    assert.ok(!text.includes('Oblak'));
  } finally {
    await stop();
  }
});
