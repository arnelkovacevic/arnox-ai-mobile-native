// Podsjetnici (Promemoria): postavke, most i alati. Telefon je simuliran; naslovi se ne pojavljuju u dnevniku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CalendarBridge, parseBridgeReply, UNAVAILABLE } from '../calendar/bridge.js';
import { DEFAULT_ALARMS } from '../calendar/tools.js';
import { ReminderStore, DEFAULT_REMINDER_SETTINGS, parseRemindersBody } from './settings.js';
import { createReminderTools, REMINDER_TOOL_NAMES } from './tools.js';

const FROM = Date.parse('2026-12-01T00:00:00+01:00');

function tool(tools: ReturnType<typeof createReminderTools>, name: string) {
  const t = tools.find((x) => x.name === name);
  assert.ok(t, `alat ${name} nije ponuđen`);
  return t;
}

test('postavke podsjetnika: zadano čitanje uvijek, pisanje pita; neispravan režim se odbija', () => {
  assert.deepEqual(DEFAULT_REMINDER_SETTINGS, { read_mode: 'always', write_mode: 'ask', write_list: null });
  assert.equal(parseRemindersBody({ read_mode: 'always', write_mode: 'ask', write_list: 'Podsjetnici' }).ok, true);
  const bad = parseRemindersBody({ read_mode: 'sometimes', write_mode: 'ask', write_list: null });
  assert.equal(bad.ok, false);
  assert.equal(parseRemindersBody({ read_mode: 'never', write_mode: 'never', write_list: 'a\u0000b' }).ok, false);
  assert.equal(parseRemindersBody({ read_mode: 'never', write_mode: 'never', write_list: 'x'.repeat(201) }).ok, false);
});

test('spremanje postavki: ponovno čitanje vraća što je sačuvano, po korisniku', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE reminder_settings (user_id INTEGER PRIMARY KEY, read_mode TEXT NOT NULL DEFAULT 'always',
    write_mode TEXT NOT NULL DEFAULT 'ask', write_list TEXT, updated_at INTEGER NOT NULL);`);
  const store = new ReminderStore(db);
  assert.deepEqual(store.get(1), DEFAULT_REMINDER_SETTINGS);
  store.save(1, { read_mode: 'ask', write_mode: 'always', write_list: 'Posao' }, 1);
  assert.deepEqual(store.get(1), { read_mode: 'ask', write_mode: 'always', write_list: 'Posao' });
  assert.deepEqual(store.get(2), DEFAULT_REMINDER_SETTINGS, 'tuđe postavke se ne vide');
});

test('odgovor telefona za podsjetnike: prihvata listu, odbija loš oblik, briše dodatna polja', () => {
  const ok = parseBridgeReply({ ok: true, reminders: [{ title: 'Kupi mlijeko', due: '2026-12-01T10:00:00.000Z', list: 'Podsjetnici', notes: 'tajno' }] });
  assert.ok(ok && ok.ok && 'reminders' in ok);
  assert.deepEqual(Object.keys(ok.reminders[0]).sort(), ['due', 'list', 'title']);
  assert.equal(parseBridgeReply({ ok: true, reminders: [{ title: 'x', due: 5, list: 'y' }] }), null);
  assert.equal(parseBridgeReply({ ok: true, reminders: [{ title: 'x', due: null, list: 'y' }] })?.ok, true);
});

test('dozvola: bez čitanja nema list_reminders, bez pisanja nema create_reminder', () => {
  const bridge = new CalendarBridge(50, 50);
  const none = createReminderTools({ userId: 1, bridge, log: () => {} });
  assert.deepEqual(none, []);
  const readOnly = createReminderTools({ userId: 1, bridge, mode: 'always', writeMode: 'never', log: () => {} });
  assert.deepEqual(readOnly.map((t) => t.name), ['list_reminders']);
  const writeOnly = createReminderTools({ userId: 1, bridge, writeMode: 'ask', log: () => {} });
  assert.deepEqual(writeOnly.map((t) => t.name), ['create_reminder']);
  assert.equal(writeOnly[0].requiresConfirmation, true, 'Pitaj traži potvrdu');
  const always = createReminderTools({ userId: 1, bridge, writeMode: 'always', log: () => {} });
  assert.equal(always[0].requiresConfirmation, false, 'Uvijek ne traži potvrdu');
  assert.deepEqual([...REMINDER_TOOL_NAMES], ['list_reminders', 'create_reminder']);
});

test('list_reminders: bez telefona je greška; zadani raspon je danas', async () => {
  const bridge = new CalendarBridge(50, 50);
  const tools = createReminderTools({ userId: 1, bridge, mode: 'always', log: () => {}, now: () => FROM + 3600000 });
  const res = await tool(tools, 'list_reminders').run({}, { userId: 1 } as never);
  assert.equal(res.ok, false);
  assert.match(String(res.error), /nisu dostupni/);
});

test('list_reminders: sortira po roku i šalje telefonu raspon', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const tools = createReminderTools({ userId: 1, bridge, mode: 'always', log: () => {}, now: () => FROM + 3600000 });
  const polling = bridge.poll(1);
  const pending = tool(tools, 'list_reminders').run({}, { userId: 1 } as never);
  const [req] = await polling;
  assert.equal(req.op, 'list_reminders');
  assert.ok(typeof req.params.from === 'string' && typeof req.params.to === 'string');
  bridge.respond(1, req.id, {
    ok: true,
    reminders: [
      { title: 'Kasno', due: '2026-12-01T15:00:00.000Z', list: 'L' },
      { title: 'Rano', due: '2026-12-01T08:00:00.000Z', list: 'L' },
    ],
  });
  const res = await pending;
  assert.equal(res.ok, true);
  const list = (res.result as { reminders: { title: string }[] }).reminders.map((r) => r.title);
  assert.deepEqual(list, ['Rano', 'Kasno']);
});

test('create_reminder: validacija naslova i roka prije slanja telefonu', async () => {
  const bridge = new CalendarBridge(50, 50);
  const tools = createReminderTools({ userId: 1, bridge, writeMode: 'always', log: () => {} });
  const create = tool(tools, 'create_reminder');
  assert.equal((await create.run({ title: '   ', due: '2026-12-02T10:00:00+01:00' }, { userId: 1 } as never)).ok, false);
  assert.equal((await create.run({ title: 'Ok', due: 'sutra' }, { userId: 1 } as never)).ok, false);
});

test('create_reminder: šalje naslov, rok, podsjetnike i listu; dnevnik bez naslova', async () => {
  const logs: string[] = [];
  const bridge = new CalendarBridge(2000, 2000);
  const tools = createReminderTools({
    userId: 1,
    bridge,
    writeMode: 'always',
    writeTarget: { list_name: 'Posao' },
    log: (l) => logs.push(l),
  });
  const polling = bridge.poll(1);
  const pending = tool(tools, 'create_reminder').run({ title: 'Tajni naslov', due: '2026-12-02T10:00:00+01:00' }, { userId: 1 } as never);
  const [req] = await polling;
  assert.equal(req.op, 'create_reminder');
  assert.deepEqual(req.params.alarms, [...DEFAULT_ALARMS]);
  assert.deepEqual(req.params.write, { list_name: 'Posao' });
  bridge.respond(1, req.id, { ok: true, created: { title: 'Tajni naslov', start: '2026-12-02T09:00:00.000Z', end: '2026-12-02T09:00:00.000Z', allDay: false, calendar: 'Posao' } });
  const res = await pending;
  assert.equal(res.ok, true);
  assert.equal(logs.some((l) => l.includes('Tajni naslov')), false, 'naslov nije u dnevniku');
  assert.ok(logs.some((l) => l.startsWith('REMINDERS create_reminder')));
});

test('create_reminder: telefon nedostupan, greška se vraća modelu', async () => {
  const bridge = new CalendarBridge(30, 30);
  const tools = createReminderTools({ userId: 1, bridge, writeMode: 'always', log: () => {} });
  const res = await tool(tools, 'create_reminder').run({ title: 'Ok', due: '2026-12-02T10:00:00+01:00' }, { userId: 1 } as never);
  assert.equal(res.ok, false);
  assert.equal(UNAVAILABLE, 'calendar_unavailable');
});
