// Pozicija: postavke, most i alat get_location. Telefon je simuliran; koordinate se ne pojavljuju u dnevniku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CalendarBridge, parseBridgeReply, UNAVAILABLE } from '../calendar/bridge.js';
import { LocationStore, DEFAULT_LOCATION_SETTINGS, parseLocationBody } from './settings.js';
import { createLocationTools, LOCATION_TOOL_NAMES } from './tools.js';
import { VERIFYING_TOOL_NAMES } from '../app.js';

const SECRET_LAT = 44.1234567;
const SECRET_LON = 17.7654321;

test('postavke pozicije: zadano pita; samo dozvoljeni režimi', () => {
  assert.deepEqual(DEFAULT_LOCATION_SETTINGS, { read_mode: 'ask' });
  assert.equal(parseLocationBody({ read_mode: 'always' }).ok, true);
  assert.equal(parseLocationBody({ read_mode: 'sometimes' }).ok, false);
  assert.equal(parseLocationBody({}).ok, false);
});

test('spremanje postavki: po korisniku', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE location_settings (user_id INTEGER PRIMARY KEY, read_mode TEXT NOT NULL DEFAULT 'ask', updated_at INTEGER NOT NULL);`);
  const store = new LocationStore(db);
  assert.deepEqual(store.get(1), DEFAULT_LOCATION_SETTINGS);
  store.save(1, { read_mode: 'never' }, 1);
  assert.deepEqual(store.get(1), { read_mode: 'never' });
  assert.deepEqual(store.get(2), DEFAULT_LOCATION_SETTINGS, 'tuđe postavke se ne vide');
});

test('odgovor telefona za poziciju: prihvata ispravne koordinate, odbija van opsega i loš oblik', () => {
  const ok = parseBridgeReply({ ok: true, location: { lat: 44.1, lon: 17.7, accuracy: 12, at: '2026-12-02T10:00:00.000Z', speed: 3 } });
  assert.ok(ok && ok.ok && 'location' in ok);
  assert.deepEqual(Object.keys(ok.location).sort(), ['accuracy', 'at', 'lat', 'lon']);
  assert.equal(parseBridgeReply({ ok: true, location: { lat: 91, lon: 0, accuracy: null, at: 'x' } }), null);
  assert.equal(parseBridgeReply({ ok: true, location: { lat: 0, lon: 181, accuracy: null, at: 'x' } }), null);
  assert.equal(parseBridgeReply({ ok: true, location: { lat: 'a', lon: 0, accuracy: null, at: 'x' } }), null);
  assert.equal(parseBridgeReply({ ok: true, location: { lat: 1, lon: 1, accuracy: -5, at: 'x' } }), null);
});

test('dozvola: "pitaj" traži potvrdu; "uvijek" ne traži', () => {
  const bridge = new CalendarBridge(50, 50);
  assert.deepEqual([...LOCATION_TOOL_NAMES], ['get_location']);
  const ask = createLocationTools({ userId: 1, bridge, mode: 'ask', log: () => {} });
  assert.equal(ask[0].requiresConfirmation, true);
  const always = createLocationTools({ userId: 1, bridge, mode: 'always', log: () => {} });
  assert.equal(always[0].requiresConfirmation, false);
  assert.equal(always[0].readOnly, true);
});

test('get_location: bez telefona je greška', async () => {
  const bridge = new CalendarBridge(50, 50);
  const [tool] = createLocationTools({ userId: 1, bridge, mode: 'always', log: () => {} });
  const res = await tool.run({}, { userId: 1 } as never);
  assert.equal(res.ok, false);
  assert.match(String(res.error), /nije dostupna/);
  assert.equal(UNAVAILABLE, 'calendar_unavailable');
});

test('get_location: koordinate se zaokružuju, dnevnik nema koordinata', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const [tool] = createLocationTools({ userId: 1, bridge, mode: 'always', log: (l) => logs.push(l) });
  const polling = bridge.poll(1);
  const pending = tool.run({}, { userId: 1 } as never);
  const [req] = await polling;
  assert.equal(req.op, 'get_location');
  bridge.respond(1, req.id, { ok: true, location: { lat: SECRET_LAT, lon: SECRET_LON, accuracy: 8.4, at: '2026-12-02T10:00:00.000Z' } });
  const res = await pending;
  assert.equal(res.ok, true);
  const r = res.result as { lat: number; lon: number; accuracy_m: number };
  assert.equal(r.lat, 44.12346);
  assert.equal(r.lon, 17.76543);
  assert.equal(r.accuracy_m, 8);
  assert.ok(logs.every((l) => !l.includes(String(SECRET_LAT)) && !l.includes(String(SECRET_LON))), 'dnevnik bez koordinata');
});

test('potvrda odgovora: samo kalendar, podsjetnici i now potvrđuju; kontakti i pozicija ne', () => {
  assert.ok(VERIFYING_TOOL_NAMES.includes('list_events'));
  assert.ok(VERIFYING_TOOL_NAMES.includes('list_reminders'));
  assert.ok(!VERIFYING_TOOL_NAMES.includes('search_contacts'), 'kontakti ne potvrđuju vijesti');
  assert.ok(!VERIFYING_TOOL_NAMES.includes('get_location'), 'pozicija ne potvrđuje vijesti');
});
