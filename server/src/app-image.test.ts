// Slike u chatu (V1): upload, granice, vlasništvo, vision provjera, prosljeđivanje Ollami, keš sposobnosti i logovi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { issueSession } from './auth/session.js';
import { IMAGE_MAX_BYTES } from './attachments/image.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const TOKEN = 'i'.repeat(48);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('SLIKA-TEST-BAJTOVI-123456789')]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('PNG-TEST')]);
let fake: FakeOllama;
let server: Server;
let base: string;
let store: AttachmentStore;
let logs: string[];
let otherToken: string;

before(async () => {
  fake = await startFakeOllama();
  store = new AttachmentStore(':memory:');
  logs = [];
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: (l) => logs.push(l),
    heartbeatMs: 60_000,
    tools: [],
    attachments: store,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const otherId = AUTH.store.createUser('drugi@example.test', 'hash-not-used', false);
  otherToken = issueSession(AUTH.store, otherId).token;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
});

async function upload(payload: unknown, token = AUTH.token): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + '/attachments/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

async function chat(body: Record<string, unknown>, token = AUTH.token): Promise<{ status: number; text: string }> {
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, text: await res.text() };
}

test('upload JPEG i PNG vraća id, tip i veličinu', async () => {
  const j = await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' });
  assert.equal(j.status, 200);
  assert.equal(j.body.kind, 'image');
  assert.equal(j.body.mime, 'image/jpeg');
  assert.equal(j.body.bytes, JPEG.length);
  assert.equal(typeof j.body.id, 'number');
  const p = await upload({ data: PNG.toString('base64'), mime: 'image/png' });
  assert.equal(p.status, 200);
});

test('upload odbija HEIC, pogrešan tip, loš base64 i preveliku sliku', async () => {
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(20, 1)]);
  assert.equal((await upload({ data: heic.toString('base64'), mime: 'image/jpeg' })).body.error, 'image_mismatch');
  assert.equal((await upload({ data: 'ab!d', mime: 'image/png' })).status, 400);
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(IMAGE_MAX_BYTES - 2, 0)]);
  const r = await upload({ data: big.toString('base64'), mime: 'image/jpeg' });
  assert.equal(r.status, 413);
  assert.equal(r.body.error, 'too_large');
});

test('upload bez sesije vraća 401', async () => {
  const res = await fetch(base + '/attachments/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 401);
});

test('chat: više od 3 slike se odbija prije modela', async () => {
  const ids: number[] = [];
  for (let i = 0; i < 4; i++) ids.push((await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' })).body.id as number);
  const before = fake.chatBodies.length;
  const r = await chat({ model: 'beta:2b', messages: [{ role: 'user', content: 'Šta je na slikama?' }], attachment_ids: ids });
  assert.equal(r.status, 400);
  assert.match(r.text, /too_many_images/);
  assert.equal(fake.chatBodies.length, before);
});

test('chat: model bez vision podrške odbija se bez poziva Ollami', async () => {
  const id = (await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' })).body.id as number;
  const before = fake.chatBodies.length;
  const r = await chat({ model: 'alfa:1b', messages: [{ role: 'user', content: 'Opiši sliku' }], attachment_ids: [id] });
  assert.equal(r.status, 400);
  assert.match(r.text, /vision_unsupported/);
  assert.equal(fake.chatBodies.length, before, 'Ollami se ne zove');
});

test('chat: tuđa slika se odbija (404)', async () => {
  const id = (await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' })).body.id as number;
  const r = await chat({ model: 'beta:2b', messages: [{ role: 'user', content: 'Opiši' }], attachment_ids: [id] }, otherToken);
  assert.equal(r.status, 404);
});

test('chat: slika stiže Ollami kao images uz poruku korisnika, base64 bez prefiksa', async () => {
  const id = (await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' })).body.id as number;
  const before = fake.chatBodies.length;
  const r = await chat({ model: 'beta:2b', messages: [{ role: 'user', content: 'Šta vidiš?' }], attachment_ids: [id] });
  assert.equal(r.status, 200);
  const sent = fake.chatBodies[before] as { messages: { role: string; content: string; images?: string[] }[] };
  const last = sent.messages[sent.messages.length - 1];
  assert.equal(last.role, 'user');
  assert.deepEqual(last.images, [JPEG.toString('base64')]);
  assert.ok(sent.messages.slice(0, -1).every((m) => m.images === undefined), 'istorija nema slike');
});

test('keš: sposobnosti modela se traže od Ollame jednom u roku TTL-a', async () => {
  const client = createOllamaClient(fake.url, 2000);
  const before = fake.paths.filter((p) => p === '/api/show').length;
  const a = await client.capabilities('beta:2b');
  const b = await client.capabilities('beta:2b');
  assert.deepEqual(a, b);
  assert.ok(a.includes('vision'));
  assert.equal(fake.paths.filter((p) => p === '/api/show').length - before, 1, 'samo jedan zahtjev /api/show');
});

test('logovi nemaju sadržaj slike ni base64', async () => {
  const sample = JPEG.toString('base64').slice(0, 24);
  const joined = logs.join('\n');
  assert.ok(!joined.includes(sample), 'u logu ne smije biti base64');
  assert.ok(logs.some((l) => l.startsWith('IMAGE upload_ok')), 'upload se bilježi bez sadržaja');
});

// Model koji nije instaliran nije "bez vision podrške": daje model_not_found, a ne vision_unsupported.
test('chat sa slikom za model koji nije instaliran: model_not_found (404)', async () => {
  const id = (await upload({ data: JPEG.toString('base64'), mime: 'image/jpeg' })).body.id as number;
  const r = await chat({ model: 'nepostojeci:1b', messages: [{ role: 'user', content: 'Zdravo' }], attachment_ids: [id] });
  assert.equal(r.status, 404);
  assert.match(r.text, /model_not_found/);
  assert.doesNotMatch(r.text, /vision_unsupported/);
});
