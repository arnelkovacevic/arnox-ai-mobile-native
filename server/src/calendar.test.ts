// Konektor Kalendar (faza 1): zadane vrijednosti, validacija, izolacija korisnika i dnevnik bez imena kalendara.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { issueSession } from './auth/session.js';
import { parseSettingsBody } from './calendar/settings.js';
import { testAuth } from './test/auth-helper.js';

const A = testAuth();
const B_ID = A.store.createUser(`cal-${randomBytes(3).toString('hex')}@test.invalid`, 'hash', false);
const B = { token: issueSession(A.store, B_ID).token };
const LOG: string[] = [];
let server: Server;
let base: string;

before(async () => {
  const app = createApp({
    accounts: A.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'k'.repeat(48) }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 300),
    log: (line) => LOG.push(line),
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function call(method: string, token: string, body?: unknown): Promise<Response> {
  return fetch(base + '/calendar/settings', {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const GOOD = {
  read_mode: 'always',
  write_mode: 'ask',
  write_account: 'you@example.com',
  write_calendar: 'you@example.com',
  selection: [{ account_name: 'you@example.com', calendar_name: 'Holidays in Italy', enabled: true }],
};

test('zadane vrijednosti: čitanje uvijek, pisanje pita; bez reda je prazan izbor', async () => {
  const r = (await (await call('GET', B.token)).json()) as { settings: { read_mode: string; write_mode: string }; selection: unknown[] };
  assert.equal(r.settings.read_mode, 'always');
  assert.equal(r.settings.write_mode, 'ask');
  assert.deepEqual(r.selection, []);
});

test('PUT sprema postavke i izbor, a GET ih vraća', async () => {
  const put = await call('PUT', A.token, { ...GOOD, read_mode: 'ask' });
  assert.equal(put.status, 200);
  const got = (await (await call('GET', A.token)).json()) as { settings: { read_mode: string }; selection: { enabled: boolean }[] };
  assert.equal(got.settings.read_mode, 'ask');
  assert.equal(got.selection[0].enabled, true);
});

test('loši unosi se odbijaju: nepoznat režim, predug naziv, kontrolni znak, nevažeći izbor', () => {
  assert.equal(parseSettingsBody({ ...GOOD, read_mode: 'sometimes' }).ok, false);
  assert.equal(parseSettingsBody({ ...GOOD, write_calendar: 'x'.repeat(201) }).ok, false);
  assert.equal(parseSettingsBody({ ...GOOD, write_account: 'a\u0007b' }).ok, false);
  assert.equal(parseSettingsBody({ ...GOOD, selection: [{ account_name: 'a', calendar_name: 'b', enabled: 'da' }] }).ok, false);
  assert.equal(parseSettingsBody({ ...GOOD, selection: 'nije niz' }).ok, false);
  assert.equal(parseSettingsBody(GOOD).ok, true);
});

test('loš PUT daje 400 i ne mijenja postojeće postavke', async () => {
  const bad = await call('PUT', A.token, { ...GOOD, read_mode: 'nope' });
  assert.equal(bad.status, 400);
  const got = (await (await call('GET', A.token)).json()) as { settings: { read_mode: string } };
  assert.equal(got.settings.read_mode, 'ask');
});

test('izolacija: korisnik B ne vidi ni ne mijenja postavke korisnika A', async () => {
  const b = (await (await call('GET', B.token)).json()) as { settings: { read_mode: string }; selection: unknown[] };
  assert.equal(b.settings.read_mode, 'always');
  assert.deepEqual(b.selection, []);
  await call('PUT', B.token, { ...GOOD, read_mode: 'never', selection: [] });
  const a = (await (await call('GET', A.token)).json()) as { settings: { read_mode: string }; selection: unknown[] };
  assert.equal(a.settings.read_mode, 'ask');
  assert.equal(a.selection.length, 1);
});

test('dnevnik ne sadrži nazive naloga ni kalendara', () => {
  const all = LOG.join('\n');
  assert.equal(all.includes('you@example.com'), false);
  assert.equal(all.includes('Holidays in Italy'), false);
  assert.equal(all.includes('CALENDAR settings_changed'), true);
});

test('bez sesije: 401', async () => {
  const res = await fetch(base + '/calendar/settings');
  assert.equal(res.status, 401);
});
