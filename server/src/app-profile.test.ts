// Profil na serveru: ime, nadimak, slika (provjera po zaglavlju), i izolacija između korisnika.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { issueSession } from './auth/session.js';
import { testAuth } from './test/auth-helper.js';
import { AVATAR_MAX_BYTES, detectImageType, normalizeField } from './auth/profile.js';

const A = testAuth();
const B_ID = A.store.createUser(`p-${randomBytes(4).toString('hex')}@test.invalid`, randomBytes(16).toString('hex'), false);
const B = { token: issueSession(A.store, B_ID).token };

let server: Server;
let base: string;

before(async () => {
  const app = createApp({
    accounts: A.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'p'.repeat(48) }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 300),
    log: () => {},
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function call(method: string, path: string, token: string, body?: unknown, contentType = 'application/json'): Promise<Response> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': contentType };
  return fetch(base + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Buffer ? (body as BodyInit) : JSON.stringify(body) });
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 2)]);

test('ime i nadimak: obrezuju se, prazno briše, predugo daje 400', async () => {
  const ok = await call('PATCH', '/auth/profile', A.token, { full_name: '  Arnel K.  ', nickname: 'Arno' });
  assert.equal(ok.status, 200);
  const me = (await (await call('GET', '/auth/me', A.token)).json()) as { user: { full_name: string; nickname: string; role: string } };
  assert.equal(me.user.full_name, 'Arnel K.');
  assert.equal(me.user.nickname, 'Arno');
  assert.equal(me.user.role, 'admin');
  await call('PATCH', '/auth/profile', A.token, { nickname: '   ' });
  const me2 = (await (await call('GET', '/auth/me', A.token)).json()) as { user: { nickname: string | null } };
  assert.equal(me2.user.nickname, null);
  const long = await call('PATCH', '/auth/profile', A.token, { full_name: 'x'.repeat(81) });
  assert.equal(long.status, 400);
  assert.equal(normalizeField('a'.repeat(40), 40).ok, true);
  assert.equal(normalizeField('a'.repeat(41), 40).ok, false);
});

test('slika: JPEG i PNG prolaze, tekst preimenovan u .jpg daje 415, prevelika 413', async () => {
  assert.equal((await call('PUT', '/auth/avatar', A.token, JPEG, 'image/jpeg')).status, 200);
  assert.equal((await call('PUT', '/auth/avatar', A.token, PNG, 'image/png')).status, 200);
  const txt = await call('PUT', '/auth/avatar', A.token, Buffer.from('ovo nije slika, samo tekst'), 'image/jpeg');
  assert.equal(txt.status, 415);
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(AVATAR_MAX_BYTES, 0)]);
  assert.equal((await call('PUT', '/auth/avatar', A.token, big, 'image/jpeg')).status, 413);
  assert.equal(detectImageType(JPEG), 'image/jpeg');
  assert.equal(detectImageType(PNG), 'image/png');
});

test('slika: vlasnik je vidi, drugi korisnik ne vidi tuđu (dobija svoju ili 404)', async () => {
  const mine = await call('GET', '/auth/avatar', A.token);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('cache-control'), 'private, no-cache');
  assert.deepEqual(Buffer.from(await mine.arrayBuffer()), PNG);
  const other = await call('GET', '/auth/avatar', B.token);
  assert.equal(other.status, 404);
  const me = (await (await call('GET', '/auth/me', B.token)).json()) as { user: { has_avatar: boolean; full_name: string | null } };
  assert.equal(me.user.has_avatar, false);
  assert.equal(me.user.full_name, null);
});

test('profil korisnika B ne menja profil korisnika A', async () => {
  await call('PATCH', '/auth/profile', B.token, { full_name: 'Korisnik B' });
  const a = (await (await call('GET', '/auth/me', A.token)).json()) as { user: { full_name: string } };
  assert.equal(a.user.full_name, 'Arnel K.');
});

test('bez sesije: profil i slika daju 401', async () => {
  const res = await fetch(base + '/auth/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 401);
  assert.equal((await fetch(base + '/auth/avatar')).status, 401);
});

test('jezik: van liste daje 400, bez upisa; ispravan jezik se vidi u /auth/me', async () => {
  const bad = await call('PATCH', '/auth/profile', A.token, { language: 'fr', full_name: 'Neće se upisati' });
  assert.equal(bad.status, 400);
  const me1 = (await (await call('GET', '/auth/me', A.token)).json()) as { user: { language: string; full_name: string } };
  assert.equal(me1.user.full_name, 'Arnel K.', 'ime se nije promijenilo kad je jezik neispravan');
  assert.equal((await call('PATCH', '/auth/profile', A.token, { language: 'it' })).status, 200);
  const me2 = (await (await call('GET', '/auth/me', A.token)).json()) as { user: { language: string } };
  assert.equal(me2.user.language, 'it');
});
