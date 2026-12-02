// Postavke alata: provjera tijela, čuvanje po korisniku, filtriranje alata i zadane vrijednosti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_TOOL_SETTINGS, ToolSettingsStore, parseToolSettingsBody, toolAllowed } from './settings.js';

const GOOD = { web_access: 'always', web_use: 'always', now_enabled: true, calc_enabled: false, attachments_enabled: true };

test('provjera tijela: web_access je nikad / pitaj / uvijek, bool polja tačnog tipa', () => {
  assert.equal(parseToolSettingsBody(GOOD).ok, true);
  for (const web_access of ['never', 'ask', 'always']) {
    assert.equal(parseToolSettingsBody({ ...GOOD, web_access }).ok, true, web_access);
  }
  assert.deepEqual(parseToolSettingsBody({ ...GOOD, web_access: 'sometimes' }), { ok: false, field: 'web_access' });
  assert.deepEqual(parseToolSettingsBody({ ...GOOD, web_use: 'sometimes' }), { ok: false, field: 'web_use' });
  assert.deepEqual(parseToolSettingsBody({ ...GOOD, now_enabled: 'yes' }), { ok: false, field: 'now_enabled' });
  assert.deepEqual(parseToolSettingsBody({ now_enabled: true }), { ok: false, field: 'web_access' });
  assert.equal(parseToolSettingsBody(null).ok, false);
});

test('zadane vrijednosti: web pita svaki put, svi ostali alati uključeni', () => {
  assert.deepEqual(DEFAULT_TOOL_SETTINGS, { web_access: 'ask', web_use: 'auto', now_enabled: true, calc_enabled: true, attachments_enabled: true });
});

test('čuvanje je po korisniku i vraća što je sačuvano', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE tool_settings (user_id INTEGER PRIMARY KEY, web_access TEXT NOT NULL DEFAULT 'ask', web_use TEXT NOT NULL DEFAULT 'auto',
    now_enabled INTEGER NOT NULL DEFAULT 1, calc_enabled INTEGER NOT NULL DEFAULT 1,
    attachments_enabled INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);`);
  const store = new ToolSettingsStore(db);
  assert.deepEqual(store.get(1), DEFAULT_TOOL_SETTINGS);
  const parsed = parseToolSettingsBody(GOOD);
  assert.ok(parsed.ok);
  store.save(1, parsed.settings, 10);
  assert.deepEqual(store.get(1), parsed.settings);
  assert.deepEqual(store.get(2), DEFAULT_TOOL_SETTINGS, 'tuđe postavke se ne vide');
});

test('filtriranje: web se ne nudi kad je "nikad"; isključen alat se ne nudi modelu', () => {
  assert.equal(toolAllowed('web_search', { ...DEFAULT_TOOL_SETTINGS, web_access: 'never' }), false);
  assert.equal(toolAllowed('web_search', { ...DEFAULT_TOOL_SETTINGS, web_access: 'ask' }), true);
  assert.equal(toolAllowed('web_search', { ...DEFAULT_TOOL_SETTINGS, web_access: 'always' }), true);
  assert.equal(toolAllowed('calc', { ...DEFAULT_TOOL_SETTINGS, calc_enabled: false }), false);
  assert.equal(toolAllowed('search_attachment', { ...DEFAULT_TOOL_SETTINGS, attachments_enabled: false }), false);
  assert.equal(toolAllowed('now', { ...DEFAULT_TOOL_SETTINGS, now_enabled: false }), false);
});
