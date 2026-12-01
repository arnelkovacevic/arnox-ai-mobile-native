// ARX kod za povezivanje: format, round-trip, kontrolna suma, neosjetljivost na velika slova/crtice/razmake,
// ruta GET /pairing-code (samo admin) i konfiguracija PUBLIC_SERVER_URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { decodePairingCode, encodePairingCode } from './pairing-code.js';
import { AccountStore } from './auth/store.js';
import { issueSession } from './auth/session.js';

const URL_ = 'http://203.0.113.10:8787';
// Referentni kodovi, izračunati i nezavisno provjereni u Pythonu (base32 + sha256).
const VECTOR = 'ARX-D1T7-8W1T-5WQK-2C1G-5RRK-4CHE-64RK-EBHM-64X3-GDSR-6W-APB0';
const VECTOR_HTTPS = 'ARX-D1T7-8W3K-78QJ-YRBJ-DSQQ-GBK5-F1GP-TW3C-CMQ6-6VVD-AK1G';

test('referentni kodovi: tačno oblik i tačna kontrolna suma', () => {
  assert.equal(encodePairingCode(URL_), VECTOR);
  assert.equal(encodePairingCode('https://arnox.example.com'), VECTOR_HTTPS);
  // Grupe po 4 znaka; posljednja grupa tijela može biti kraća, a kontrolna grupa ima uvijek 4 znaka.
  assert.match(VECTOR, /^ARX(-[0-9A-Z]{1,4})+$/);
  assert.match(VECTOR, /-[0-9A-Z]{4}$/);
});

test('round-trip za IP, IP s portom i https s domenom', () => {
  for (const url of [URL_, 'http://192.168.1.10', 'https://arnox.example.com', 'http://arnox.local:8080']) {
    assert.deepEqual(decodePairingCode(encodePairingCode(url)), { ok: true, url });
  }
});

test('neosjetljivo na velika i mala slova, crtice i razmake', () => {
  assert.deepEqual(decodePairingCode(VECTOR.toLowerCase()), { ok: true, url: URL_ });
  assert.deepEqual(decodePairingCode('  ARX D1T7 8W1T 5WQK 2C1G 5RRK 4CHE 64RK EBHM 64X3 GDSR 6WAPB0 '), { ok: true, url: URL_ });
  assert.deepEqual(decodePairingCode(VECTOR.replace(/-/g, '')), { ok: true, url: URL_ });
});

test('greška u jednom znaku pada na kontrolnoj sumi', () => {
  // Zamijenjen znak u tijelu (1 -> 2).
  assert.deepEqual(decodePairingCode(VECTOR.replace('D1T7', 'D2T7')), { ok: false, reason: 'checksum' });
  // Zamijenjen znak u kontrolnoj grupi.
  assert.deepEqual(decodePairingCode(VECTOR.replace('APB0', 'APB1')), { ok: false, reason: 'checksum' });
});

test('loš prefiks, prazan tekst i prekratak kod se odbijaju bez pada', () => {
  assert.deepEqual(decodePairingCode('https://example.com'), { ok: false, reason: 'prefix' });
  assert.deepEqual(decodePairingCode('   '), { ok: false, reason: 'empty' });
  assert.deepEqual(decodePairingCode('ARX-AB'), { ok: false, reason: 'checksum' });
});

test('PUBLIC_SERVER_URL: samo http(s) adresa bez putanje; prazno = nije postavljeno', () => {
  const base = { SERVER_TOKEN: 'a'.repeat(48) };
  assert.equal(loadConfig(base).publicServerUrl, null);
  assert.equal(loadConfig({ ...base, PUBLIC_SERVER_URL: '  http://203.0.113.10:8787/ ' }).publicServerUrl, 'http://203.0.113.10:8787');
  assert.throws(() => loadConfig({ ...base, PUBLIC_SERVER_URL: 'ftp://x:21' }));
  assert.throws(() => loadConfig({ ...base, PUBLIC_SERVER_URL: 'http://x:8787/putanja' }));
  assert.throws(() => loadConfig({ ...base, PUBLIC_SERVER_URL: 'http://x:8787?a=1' }));
});

// Ruta GET /pairing-code: admin dobija kod; korisnik 403; bez sesije 401; bez PUBLIC_SERVER_URL 503.
async function withServer(env: Record<string, string>, fn: (base: string, tokens: { admin: string; user: string }) => Promise<void>) {
  const store = new AccountStore(':memory:');
  const adminId = store.createUser('admin@example.com', 'hash', true);
  const userId = store.createUser('user@example.com', 'hash', false);
  const admin = issueSession(store, adminId).token;
  const user = issueSession(store, userId).token;
  const app = createApp({
    accounts: store,
    config: loadConfig({ SERVER_TOKEN: 'a'.repeat(48), ...env }),
    ollama: createOllamaClient('http://127.0.0.1:1', 300),
    log: () => {},
  });
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn(base, { admin, user });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('GET /pairing-code: admin dobija kod za PUBLIC_SERVER_URL', async () => {
  await withServer({ PUBLIC_SERVER_URL: URL_ }, async (base, t) => {
    const res = await fetch(`${base}/pairing-code`, { headers: { Authorization: `Bearer ${t.admin}` } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { code: VECTOR, formatVersion: 1 });
    // Kod se ne mijenja između dva poziva.
    const again = (await (await fetch(`${base}/pairing-code`, { headers: { Authorization: `Bearer ${t.admin}` } })).json()) as { code: string };
    assert.equal(again.code, VECTOR);
  });
});

test('GET /pairing-code: korisnik bez admin prava dobija 403, bez sesije 401', async () => {
  await withServer({ PUBLIC_SERVER_URL: URL_ }, async (base, t) => {
    const userRes = await fetch(`${base}/pairing-code`, { headers: { Authorization: `Bearer ${t.user}` } });
    assert.equal(userRes.status, 403);
    assert.deepEqual(await userRes.json(), { error: 'forbidden' });
    assert.equal((await fetch(`${base}/pairing-code`)).status, 401);
  });
});

test('GET /pairing-code: bez PUBLIC_SERVER_URL vraća 503 i nikad ne izmišlja adresu', async () => {
  await withServer({}, async (base, t) => {
    const res = await fetch(`${base}/pairing-code`, { headers: { Authorization: `Bearer ${t.admin}` } });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'public_url_not_set' });
  });
});
