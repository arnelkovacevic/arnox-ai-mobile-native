// Ruta /favicon/<domena>: traži sesiju, vraća samo sliku, a loše domene odbija.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { FaviconService } from './favicon/favicon.js';
import type { NetDeps } from './tools/web-fetch.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
let server: Server;
let base: string;

const net: NetDeps = {
  async resolve() {
    return ['93.184.216.34'];
  },
  async send() {
    return { status: 200, contentType: 'image/png', body: PNG };
  },
};

before(async () => {
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'f'.repeat(48) }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 500),
    log: () => {},
    favicons: new FaviconService(net),
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('bez sesije ikona se ne vraća (401)', async () => {
  const res = await fetch(`${base}/favicon/acmilan.com`);
  assert.equal(res.status, 401);
});

test('sa sesijom vraća sliku sa tipom i bez keširanja u javnosti', async () => {
  const res = await fetch(`${base}/favicon/acmilan.com`, { headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('cache-control'), 'private, max-age=86400');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
});

test('IP adresa kao domena se odbija (404)', async () => {
  const res = await fetch(`${base}/favicon/127.0.0.1`, { headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(res.status, 404);
});

test('POST na ikonu je zabranjen (405)', async () => {
  const res = await fetch(`${base}/favicon/acmilan.com`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${AUTH.token}` },
  });
  assert.equal(res.status, 405);
});
