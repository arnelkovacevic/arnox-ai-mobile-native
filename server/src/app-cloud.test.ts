// Rutiranje modela: cloud model (prefiks "openrouter:") ide na cloud klijent, lokalni na Ollamu,
// i to s ključem korisnika iz zaglavlja. /models ne nudi cloud modele. Bez stvarne mreže (lažni klijenti).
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
let cloudKeys: string[];

const KEY = 'kljuc-korisnika';
const headers = (key: string | null = KEY) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${AUTH.token}`,
  ...(key === null ? {} : { 'X-Cloud-Key': key }),
});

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
    cloudClient: cloud
      ? (_model, key) => {
          cloudKeys.push(key);
          return cloud;
        }
      : undefined,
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

test('GET /models: server ne nudi cloud modele (svako bira svoje u aplikaciji)', async () => {
  fake.setMode('chat-ok');
  await start(config(), fakeCloud());
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    const body = (await res.json()) as { models: { provider: string }[] };
    assert.ok(body.models.length > 0);
    assert.ok(body.models.every((m) => m.provider === 'ollama'));
  } finally {
    await stop();
  }
});

test('POST /chat sa cloud modelom ide na cloud klijent, a ne na Ollamu', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  cloudKeys = [];
  await start(config(), fakeCloud());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ model: CLOUD_ID, messages: [{ role: 'user', content: 'zdravo' }] }),
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('Oblak'), 'odgovor dolazi iz cloud klijenta');
    assert.ok(!text.includes('Zdravo'), 'odgovor nije iz Ollame');
    assert.deepEqual(cloudCalls, [CLOUD_ID]);
    assert.deepEqual(cloudKeys, [KEY]);
  } finally {
    await stop();
  }
});

test('POST /chat sa cloud modelom i uključenim alatima: ne provjerava Ollamu, odgovara preko clouda', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  cloudKeys = [];
  await start(config(), fakeCloud());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: headers(),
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

test('POST /chat sa cloud modelom bez ključa korisnika: greška cloud_no_key, bez poziva clouda i Ollame', async () => {
  fake.setMode('chat-ok');
  cloudCalls = [];
  cloudKeys = [];
  await start(config(), fakeCloud());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: headers(null),
      body: JSON.stringify({ model: CLOUD_ID, messages: [{ role: 'user', content: 'zdravo' }] }),
    });
    const text = await res.text();
    assert.ok(text.includes('cloud_no_key'));
    assert.ok(!text.includes('Zdravo'), 'cloud model ne smije pasti na Ollamu');
    assert.deepEqual(cloudCalls, []);
  } finally {
    await stop();
  }
});
