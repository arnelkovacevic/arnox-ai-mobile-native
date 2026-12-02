// Kalendar, faza 2: most prema telefonu, proračun slobodnih termina i alati za model.
// Događaji se ne spremaju; telefon je simuliran. Naslovi se ne pojavljuju u dnevniku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CalendarBridge, parseBridgeReply, UNAVAILABLE } from './bridge.js';
import { findFreeSlots, isoInZone, mergeBusy, zonedToMs } from './free-time.js';
import { createCalendarTools, MAX_EVENTS } from './tools.js';

const DAY = 86400000;
const FROM = Date.parse('2026-12-01T00:00:00+01:00');
const TO = FROM + 2 * DAY;

test('most: bez telefona koji čeka, zahtjev odmah daje grešku (nikad prazna lista)', async () => {
  const bridge = new CalendarBridge(50, 50);
  assert.deepEqual(await bridge.request(1, 'list_events', {}), { ok: false, error: UNAVAILABLE });
});

test('most: telefon dobija zahtjev i odgovara; odgovor drugog korisnika se odbija', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const polling = bridge.poll(1);
  const pending = bridge.request(1, 'list_events', { from: 'x' });
  const [req] = await polling;
  assert.equal(req.op, 'list_events');
  assert.equal(bridge.respond(2, req.id, { ok: true, events: [] }), false, 'tuđi korisnik ne može odgovoriti');
  assert.equal(bridge.respond(1, req.id, { ok: true, events: [] }), true);
  assert.deepEqual(await pending, { ok: true, events: [] });
});

test('most: bez odgovora u roku, greška nedostupnosti (timeout), bez zadržavanja', async () => {
  const bridge = new CalendarBridge(30, 2000);
  const polling = bridge.poll(1);
  const pending = bridge.request(1, 'list_events', {});
  await polling;
  assert.deepEqual(await pending, { ok: false, error: UNAVAILABLE });
});

test('most: čekanje bez zahtjeva vraća prazan niz posle isteka', async () => {
  const bridge = new CalendarBridge(30, 30);
  assert.deepEqual(await bridge.poll(5), []);
});

test('provjera odgovora telefona: odbija dodatna polja i predugačke tekstove', () => {
  // Dodatna polja (bilješke, pozvani...) se ne prenose dalje: iz odgovora se uzimaju samo dozvoljena polja.
  const kept = parseBridgeReply({ ok: true, events: [{ title: 'A', start: 'x', end: 'y', allDay: false, calendar: 'K', notes: 'tajno' }] });
  assert.ok(kept && kept.ok);
  assert.equal('notes' in kept.events[0], false);
  assert.equal(parseBridgeReply({ ok: true, events: [{ title: 'x'.repeat(201), start: 'x', end: 'y', allDay: false, calendar: 'K' }] }), null);
  assert.equal(parseBridgeReply({ ok: false, error: 'nedostupno' })?.ok, false);
});

test('proračun: slobodni termini su unutar radnog vremena i zaobilaze zauzeća', () => {
  const day = zonedToMs(2026, 12, 1, 0, 0, 'Europe/Rome');
  const busy = [{ start: zonedToMs(2026, 12, 1, 10, 0, 'Europe/Rome'), end: zonedToMs(2026, 12, 1, 11, 0, 'Europe/Rome') }];
  const slots = findFreeSlots(busy, day, day + DAY, 60, '09:00', '18:00');
  assert.equal(isoInZone(slots[0].start), '2026-12-01T09:00:00+01:00');
  assert.equal(isoInZone(slots[0].end), '2026-12-01T10:00:00+01:00');
  assert.equal(isoInZone(slots[1].start), '2026-12-01T11:00:00+01:00');
});

test('proračun: spajanje preklapajućih zauzeća i ISO s offsetom', () => {
  const merged = mergeBusy([{ start: 10, end: 20 }, { start: 15, end: 30 }, { start: 40, end: 50 }]);
  assert.deepEqual(merged, [{ start: 10, end: 30 }, { start: 40, end: 50 }]);
  assert.match(isoInZone(FROM), /\+01:00$/);
});

function toolsWith(bridge: CalendarBridge, mode: 'ask' | 'always', logs: string[] = [], exclude: { account_name: string; calendar_name: string }[] = []) {
  return createCalendarTools({ userId: 1, bridge, mode, exclude, log: (l) => logs.push(l) });
}

test('alati: "Pitaj" traži potvrdu, "Uvijek" ne traži', () => {
  const bridge = new CalendarBridge();
  assert.equal(toolsWith(bridge, 'ask').every((t) => t.requiresConfirmation), true);
  assert.equal(toolsWith(bridge, 'always').every((t) => !t.requiresConfirmation), true);
});

test('list_events: raspon preko 31 dan se odbija, a nedostupan telefon daje grešku', async () => {
  const bridge = new CalendarBridge(30, 30);
  const list = toolsWith(bridge, 'always').find((t) => t.name === 'list_events')!;
  const tooLong = await list.run({ from: '2026-01-01T00:00:00+01:00', to: '2026-03-01T00:00:00+01:00' });
  assert.equal(tooLong.ok, false);
  const unavailable = await list.run({ from: new Date(FROM).toISOString(), to: new Date(TO).toISOString() });
  assert.deepEqual(unavailable, { ok: false, error: 'kalendar nije dostupan dok je aplikacija zatvorena' });
});

test('list_events: više od 100 događaja daje truncated i broj; naslovi ne idu u dnevnik', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const list = toolsWith(bridge, 'always', logs).find((t) => t.name === 'list_events')!;
  const polling = bridge.poll(1);
  const running = list.run({ from: new Date(FROM).toISOString(), to: new Date(TO).toISOString() });
  const [req] = await polling;
  const events = Array.from({ length: MAX_EVENTS + 5 }, (_, i) => ({
    title: `Tajni sastanak ${i}`,
    start: new Date(FROM + i * 60000).toISOString(),
    end: new Date(FROM + i * 60000 + 30000).toISOString(),
    allDay: false,
    calendar: 'Posao',
  }));
  bridge.respond(1, req.id, { ok: true, events });
  const r = (await running) as { ok: boolean; result: { events: unknown[]; truncated: boolean; count: number } };
  assert.equal(r.ok, true);
  assert.equal(r.result.events.length, MAX_EVENTS);
  assert.equal(r.result.truncated, true);
  assert.equal(r.result.count, MAX_EVENTS + 5);
  const all = logs.join('\n');
  assert.equal(all.includes('Tajni sastanak'), false);
  assert.equal(all.includes('Posao'), false);
  assert.match(all, /CALENDAR list_events user=1 from=.* to=.* events=105 ok=true/);
});

test('find_free_time: trajanje van 5–480 minuta se odbija', async () => {
  const bridge = new CalendarBridge(30, 30);
  const find = toolsWith(bridge, 'always').find((t) => t.name === 'find_free_time')!;
  const r = await find.run({ from: new Date(FROM).toISOString(), to: new Date(TO).toISOString(), minutes: 1000 });
  assert.equal(r.ok, false);
});

test('isključeni kalendari se ne šalju telefonu (zahtjev nosi listu isključenih)', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const list = toolsWith(bridge, 'always', [], [{ account_name: 'Gmail', calendar_name: 'Holidays' }]).find((t) => t.name === 'list_events')!;
  const polling = bridge.poll(1);
  void list.run({ from: new Date(FROM).toISOString(), to: new Date(TO).toISOString() });
  const [req] = await polling;
  assert.deepEqual(req.params.exclude, [{ account_name: 'Gmail', calendar_name: 'Holidays' }]);
  bridge.respond(1, req.id, { ok: true, events: [] });
});

test('zadani raspon: bez datuma uzima DANAS (00–24, zona Europe/Rome), bez pitanja', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const now = Date.parse('2026-12-01T15:19:00Z');
  const list = createCalendarTools({ userId: 1, bridge, mode: 'always', exclude: [], log: (l) => logs.push(l), now: () => now })
    .find((t) => t.name === 'list_events')!;
  const polling = bridge.poll(1);
  void list.run({});
  const [req] = await polling;
  assert.equal(req.params.from, '2026-11-30T23:00:00.000Z');
  assert.equal(req.params.to, '2026-12-01T23:00:00.000Z');
  bridge.respond(1, req.id, { ok: true, events: [] });
});

test('find_free_time: zadano cijeli dan 00:00–24:00 (slobodan termin i u 00:00 i u 23:00)', () => {
  const day = zonedToMs(2026, 12, 1, 0, 0, 'Europe/Rome');
  const busy = [{ start: zonedToMs(2026, 12, 1, 9, 0, 'Europe/Rome'), end: zonedToMs(2026, 12, 1, 10, 0, 'Europe/Rome') }];
  const slots = findFreeSlots(busy, day, day + DAY, 60, '00:00', '24:00');
  assert.equal(isoInZone(slots[0].start), '2026-12-01T00:00:00+01:00');
  assert.equal(isoInZone(slots[slots.length - 1].end), '2026-12-02T00:00:00+01:00');
});

function writeTools(bridge: CalendarBridge, writeMode: 'ask' | 'always' | 'never', logs: string[] = []) {
  return createCalendarTools({ userId: 1, bridge, writeMode, writeTarget: { account_name: 'Gmail', calendar_name: 'you@example.com' }, exclude: [], log: (l) => logs.push(l) });
}

test('upis: "Nikad" alat ne postoji; "Pitaj" traži potvrdu; "Uvijek" ne traži', () => {
  const bridge = new CalendarBridge();
  assert.equal(writeTools(bridge, 'never').some((t) => t.name === 'create_event'), false);
  const ask = writeTools(bridge, 'ask').find((t) => t.name === 'create_event')!;
  const always = writeTools(bridge, 'always').find((t) => t.name === 'create_event')!;
  assert.equal(ask.requiresConfirmation, true);
  assert.equal(always.requiresConfirmation, false);
});

test('upis: podsjetnici su uvijek 30 min prije i na početku; zahtjev nosi kalendar za pisanje', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const create = writeTools(bridge, 'always', logs).find((t) => t.name === 'create_event')!;
  const polling = bridge.poll(1);
  void create.run({ title: 'Sastanak', start: '2026-12-02T10:00:00+01:00', end: '2026-12-02T11:00:00+01:00' });
  const [req] = await polling;
  assert.deepEqual(req.params.alarms, [-30, 0]);
  assert.deepEqual(req.params.write, { account_name: 'Gmail', calendar_name: 'you@example.com' });
  bridge.respond(1, req.id, { ok: true, created: { title: 'Sastanak', start: '2026-12-02T09:00:00.000Z', end: '2026-12-02T10:00:00.000Z', allDay: false, calendar: 'you@example.com' } });
  assert.equal(logs.some((l) => l.includes('Sastanak')), false, 'naslov nije u dnevniku');
});

test('upis: loš naslov, kraj prije početka i predugo trajanje se odbijaju bez poziva telefonu', async () => {
  const bridge = new CalendarBridge(30, 30);
  const create = writeTools(bridge, 'always').find((t) => t.name === 'create_event')!;
  assert.equal((await create.run({ title: '   ', start: '2026-12-02T10:00:00+01:00', end: '2026-12-02T11:00:00+01:00' })).ok, false);
  assert.equal((await create.run({ title: 'x\u0007', start: '2026-12-02T10:00:00+01:00', end: '2026-12-02T11:00:00+01:00' })).ok, false);
  assert.equal((await create.run({ title: 'A', start: '2026-12-02T11:00:00+01:00', end: '2026-12-02T10:00:00+01:00' })).ok, false);
  assert.equal((await create.run({ title: 'A', start: '2026-12-02T00:00:00+01:00', end: '2026-12-20T00:00:00+01:00' })).ok, false);
});

test('upis: bez telefona koji čeka, greška (nema tihog upisa)', async () => {
  const bridge = new CalendarBridge(30, 30);
  const create = writeTools(bridge, 'always').find((t) => t.name === 'create_event')!;
  const r = await create.run({ title: 'Test', start: '2026-12-02T10:00:00+01:00', end: '2026-12-02T11:00:00+01:00' });
  assert.deepEqual(r, { ok: false, error: 'kalendar nije dostupan dok je aplikacija zatvorena' });
});
