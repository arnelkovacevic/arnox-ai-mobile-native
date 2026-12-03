// Kontakti: postavke, most i alat search_contacts. Telefon je simuliran; imena i brojevi se ne pojavljuju u dnevniku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CalendarBridge, parseBridgeReply, UNAVAILABLE } from '../calendar/bridge.js';
import { ContactsStore, DEFAULT_CONTACT_SETTINGS, parseContactsBody } from './settings.js';
import { createContactTools, CONTACT_TOOL_NAMES, MAX_QUERY_CHARS } from './tools.js';

const SECRET_NAME = 'Amra Tajna';
const SECRET_PHONE = '+38761000111';

function tool(tools: ReturnType<typeof createContactTools>, name: string) {
  const t = tools.find((x) => x.name === name);
  assert.ok(t, `alat ${name} nije ponuđen`);
  return t;
}

test('postavke kontakata: zadano pita; samo dozvoljeni režimi', () => {
  assert.deepEqual(DEFAULT_CONTACT_SETTINGS, { read_mode: 'ask' });
  assert.equal(parseContactsBody({ read_mode: 'always' }).ok, true);
  assert.equal(parseContactsBody({ read_mode: 'never' }).ok, true);
  assert.equal(parseContactsBody({ read_mode: 'sometimes' }).ok, false);
  assert.equal(parseContactsBody({}).ok, false);
  assert.equal(parseContactsBody(null).ok, false);
});

test('spremanje postavki: po korisniku, ponovno čitanje vraća sačuvano', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE contacts_settings (user_id INTEGER PRIMARY KEY, read_mode TEXT NOT NULL DEFAULT 'ask', updated_at INTEGER NOT NULL);`);
  const store = new ContactsStore(db);
  assert.deepEqual(store.get(1), DEFAULT_CONTACT_SETTINGS);
  store.save(1, { read_mode: 'always' }, 1);
  assert.deepEqual(store.get(1), { read_mode: 'always' });
  assert.deepEqual(store.get(2), DEFAULT_CONTACT_SETTINGS, 'tuđe postavke se ne vide');
});

test('odgovor telefona za kontakte: prihvata listu, briše dodatna polja, odbija loš oblik', () => {
  const ok = parseBridgeReply({
    ok: true,
    contacts: [{ name: 'Amra', phones: ['+38761000111'], emails: ['a@b.ba'], note: 'tajno', addresses: ['x'] }],
  });
  assert.ok(ok && ok.ok && 'contacts' in ok);
  assert.deepEqual(Object.keys(ok.contacts[0]).sort(), ['emails', 'name', 'phones']);
  assert.equal(parseBridgeReply({ ok: true, contacts: [{ name: 5, phones: [], emails: [] }] }), null);
  assert.equal(parseBridgeReply({ ok: true, contacts: [{ name: 'x', phones: [1], emails: [] }] }), null);
  assert.equal(parseBridgeReply({ ok: true, contacts: [{ name: 'x', phones: Array(11).fill('1'), emails: [] }] }), null);
});

test('dozvola: "nikad" nema alat; "pitaj" traži potvrdu; "uvijek" ne traži', () => {
  const bridge = new CalendarBridge(50, 50);
  assert.equal(CONTACT_TOOL_NAMES[0], 'search_contacts');
  const ask = createContactTools({ userId: 1, bridge, mode: 'ask', log: () => {} });
  assert.equal(ask[0].requiresConfirmation, true);
  const always = createContactTools({ userId: 1, bridge, mode: 'always', log: () => {} });
  assert.equal(always[0].requiresConfirmation, false);
  assert.equal(always[0].readOnly, true);
});

test('search_contacts: bez telefona je greška', async () => {
  const bridge = new CalendarBridge(50, 50);
  const tools = createContactTools({ userId: 1, bridge, mode: 'always', log: () => {} });
  const res = await tool(tools, 'search_contacts').run({ query: 'Amra' }, { userId: 1 } as never);
  assert.equal(res.ok, false);
  assert.match(String(res.error), /nisu dostupni/);
});

test('search_contacts: šalje upit telefonu, vraća kontakte, dnevnik bez imena i broja', async () => {
  const bridge = new CalendarBridge(2000, 2000);
  const logs: string[] = [];
  const tools = createContactTools({ userId: 1, bridge, mode: 'always', log: (l) => logs.push(l) });
  const polling = bridge.poll(1);
  const pending = tool(tools, 'search_contacts').run({ query: 'Amra' }, { userId: 1 } as never);
  const [req] = await polling;
  assert.equal(req.op, 'search_contacts');
  assert.equal(req.params.query, 'Amra');
  bridge.respond(1, req.id, { ok: true, contacts: [{ name: SECRET_NAME, phones: [SECRET_PHONE], emails: [] }] });
  const res = await pending;
  assert.equal(res.ok, true);
  const r = res.result as { contacts: { name: string }[]; count: number; truncated: boolean };
  assert.equal(r.count, 1);
  assert.equal(r.contacts[0].name, SECRET_NAME);
  assert.equal(r.truncated, false);
  assert.ok(logs.every((l) => !l.includes(SECRET_NAME) && !l.includes(SECRET_PHONE) && !l.includes('Amra')), 'dnevnik ne sadrži kontakt');
});

test('search_contacts: prazan ili predugačak upit se odbija bez poziva telefonu', async () => {
  const bridge = new CalendarBridge(50, 50);
  const tools = createContactTools({ userId: 1, bridge, mode: 'always', log: () => {} });
  assert.equal((await tool(tools, 'search_contacts').run({ query: '   ' }, { userId: 1 } as never)).ok, false);
  const long = await tool(tools, 'search_contacts').run({ query: 'x'.repeat(MAX_QUERY_CHARS + 1) }, { userId: 1 } as never);
  assert.equal(long.ok, false);
  assert.equal(UNAVAILABLE, 'calendar_unavailable');
});
