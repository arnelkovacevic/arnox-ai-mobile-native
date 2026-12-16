// Brisanje događaja i pregled prije potvrde. Telefon je simuliran; ništa se ne sprema ni ne loguje.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CalendarBridge, parseBridgeReply, type BridgeEvent, type BridgeRequest } from './bridge.js';
import { CalendarStore, parseSettingsBody } from './settings.js';
import { createCalendarTools } from './tools.js';
import { createGmailTools } from '../gmail/tools.js';
import { GMAIL_TOOL_NAMES, type GmailToolName, type ToolMode } from '../gmail/permissions.js';
import type { GmailApi } from '../gmail/api.js';

const EVENT: BridgeEvent = { title: 'Zubar', start: '2026-12-17T09:00:00.000Z', end: '2026-12-17T10:00:00.000Z', allDay: false, calendar: 'Posao', id: 'ev-1', recurring: true };

function tools(bridge: CalendarBridge, deleteMode: 'never' | 'ask' | 'always', mode: 'ask' | 'always' | undefined = 'always', logs: string[] = []) {
  return createCalendarTools({ userId: 1, bridge, mode, deleteMode, exclude: [], log: (l) => logs.push(l) });
}

// Simulirani telefon: odgovara na jedan zahtjev datim događajima.
async function phone(bridge: CalendarBridge, events: BridgeEvent[]): Promise<BridgeRequest> {
  const [req] = await bridge.poll(1);
  bridge.respond(1, req.id, { ok: true, events });
  return req;
}

test('delete_event: nudi se samo kad brisanje nije "Nikad" i čitanje je uključeno', () => {
  const bridge = new CalendarBridge();
  const has = (list: { name: string }[]) => list.some((t) => t.name === 'delete_event');
  assert.equal(has(tools(bridge, 'never')), false);
  assert.equal(has(createCalendarTools({ userId: 1, bridge, deleteMode: 'ask', exclude: [], log: () => {} })), false);
  assert.equal(tools(bridge, 'ask').find((t) => t.name === 'delete_event')!.requiresConfirmation, true);
  assert.equal(tools(bridge, 'always').find((t) => t.name === 'delete_event')!.requiresConfirmation, false);
});

test('delete_event: pregled samo traži događaj, a brisanje šalje poseban zahtjev; naslov se ne loguje', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const del = tools(bridge, 'ask', 'always', logs).find((t) => t.name === 'delete_event')!;
  const args = { event_id: 'ev-1', start: '2026-12-17T10:00:00+01:00' };

  let seen = phone(bridge, [EVENT]);
  const preview = await del.preview!(args);
  assert.equal((await seen).op, 'get_event');
  assert.deepEqual(preview, { ok: true, info: { title: 'Zubar', start: EVENT.start, end: EVENT.end, allDay: false, calendar: 'Posao', recurring: true } });

  seen = phone(bridge, [EVENT]);
  const done = await del.run(args);
  const req = await seen;
  assert.equal(req.op, 'delete_event');
  assert.deepEqual(req.params, { id: 'ev-1', start: EVENT.start, exclude: [] });
  assert.equal(done.ok, true);
  assert.equal(logs.join('\n').includes('Zubar'), false);
});

test('delete_event: nepostojeći događaj i neispravni argumenti daju grešku', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const del = tools(bridge, 'always').find((t) => t.name === 'delete_event')!;
  const seen = phone(bridge, []);
  assert.deepEqual(await del.run({ event_id: 'x', start: EVENT.start }), { ok: false, error: 'događaj nije pronađen' });
  await seen;
  assert.equal((await del.run({ event_id: '', start: EVENT.start })).ok, false);
  assert.equal((await del.run({ event_id: 'x', start: 'sutra' })).ok, false);
});

test('odgovor telefona: id i recurring su opcioni, pogrešan tip se odbija', () => {
  const ok = parseBridgeReply({ ok: true, events: [EVENT] });
  assert.ok(ok && ok.ok && 'events' in ok);
  assert.equal(ok.events[0].id, 'ev-1');
  assert.equal(parseBridgeReply({ ok: true, events: [{ ...EVENT, id: 'x'.repeat(301) }] }), null);
  assert.equal(parseBridgeReply({ ok: true, events: [{ ...EVENT, recurring: 'da' }] }), null);
});

test('postavke: delete_mode je zadano "ask", a stara aplikacija ga ne briše', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE calendar_settings (user_id INTEGER PRIMARY KEY, read_mode TEXT, write_mode TEXT, delete_mode TEXT NOT NULL DEFAULT 'ask', write_account TEXT, write_calendar TEXT, updated_at INTEGER);
    CREATE TABLE calendar_selection (user_id INTEGER, account_name TEXT, calendar_name TEXT, enabled INTEGER);`);
  const store = new CalendarStore(db);
  assert.equal(store.get(1).settings.delete_mode, 'ask');
  const body = { read_mode: 'always', write_mode: 'ask', write_account: null, write_calendar: null, selection: [] };

  const first = parseSettingsBody({ ...body, delete_mode: 'never' });
  assert.ok(first.ok);
  store.save(1, first.settings, [], 1);
  const old = parseSettingsBody(body);
  assert.ok(old.ok);
  store.save(1, old.settings, [], 2);
  assert.equal(store.get(1).settings.delete_mode, 'never');
  assert.equal(parseSettingsBody({ ...body, delete_mode: 'nekad' }).ok, false);
});

test('gmail pregled: predmet i pošiljalac poruke, bez njih kad Google ne odgovori', async () => {
  const modes = Object.fromEntries(GMAIL_TOOL_NAMES.map((n) => [n, 'ask'])) as Record<GmailToolName, ToolMode>;
  let broken = false;
  const calls: string[] = [];
  const api = {
    async call(_user: number, method: string, path: string) {
      calls.push(`${method} ${path}`);
      if (broken) throw new Error('nema veze');
      return { payload: { headers: [{ name: 'From', value: 'Ana <ana@example.com>' }, { name: 'Subject', value: 'Račun' }] } };
    },
  } as unknown as GmailApi;
  const logs: string[] = [];
  const list = createGmailTools({ api, userId: 1, log: (l) => logs.push(l), now: () => 0 }, modes);
  const trash = list.find((t) => t.name === 'move_message_to_trash')!;

  assert.deepEqual(await trash.preview!({ message_id: 'm1' }), { ok: true, info: { subject: 'Račun', from: 'Ana <ana@example.com>' } });
  assert.equal(calls.every((c) => c.startsWith('GET ')), true, 'pregled ništa ne mijenja');
  assert.equal(logs.join('\n').includes('Račun'), false);
  assert.equal(await list.find((t) => t.name === 'send_email_message')!.preview!({ to: 'a@example.com' }), null);
  broken = true;
  assert.equal(await trash.preview!({ message_id: 'm1' }), null);
});
