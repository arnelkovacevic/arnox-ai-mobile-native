// Ekran Sistem i motor i Arhiviranje: rute su iza sesije, stanje Maca dolazi iz izvora, zauzeće iz baze.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const TOKEN = 's'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let store: AttachmentStore;

before(async () => {
  fake = await startFakeOllama();
  store = new AttachmentStore(':memory:');
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => undefined,
    heartbeatMs: 60_000,
    tools: [],
    attachments: store,
    systemSampler: {
      async sample() {
        return { device: { name: 'MacBook Pro 2018', model: 'MacBookPro15,1', cpu: 'Intel Core i7-8850H', ramGb: 16 }, cpuPercent: 6, cpuModelGhz: 2.6, cores: 12, ramUsedBytes: 100, ramTotalBytes: 200, diskUsedBytes: 300, diskTotalBytes: 400, gpu: false };
      },
      async details() {
        return { osVersion: '15.5', uptimeSeconds: 90061, cores: 12, cpuGhz: 2.6 };
      },
    },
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

test('stanje Maca: bez sesije 401, sa sesijom vraća procesor, memoriju i disk, bez GPU-a', async () => {
  const anon = await fetch(base + '/system/stats');
  assert.equal(anon.status, 401);
  const res = await fetch(base + '/system/stats', { headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(res.status, 200);
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.cpuPercent, 6);
  assert.equal(body.ramTotalBytes, 200);
  assert.equal(body.diskTotalBytes, 400);
  assert.equal(body.gpu, false);
});

test('zauzeće priloga: bez sesije 401, sa sesijom brojevi za korisnika', async () => {
  const anon = await fetch(base + '/attachments/usage');
  assert.equal(anon.status, 401);
  const res = await fetch(base + '/attachments/usage', { headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { documents: { count: number; bytes: number }; images: { count: number; bytes: number } };
  assert.equal(body.documents.count, 0);
  assert.equal(body.images.count, 0);
});

test('detalji uređaja: bez sesije 401, sa sesijom macOS, vrijeme rada, Ollama i glas', async () => {
  const anon = await fetch(base + '/system/details');
  assert.equal(anon.status, 401);
  const res = await fetch(base + '/system/details', { headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(res.status, 200);
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.osVersion, '15.5');
  assert.equal(body.uptimeSeconds, 90061);
  assert.equal(body.ollamaVersion, '0.0.0-test');
  assert.equal(body.modelsCount, 2);
  assert.equal(body.voiceReady, false);
  assert.ok(!JSON.stringify(body).includes('serial'), 'serijski broj se ne šalje');
});
