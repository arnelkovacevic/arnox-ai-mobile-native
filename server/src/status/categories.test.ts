// Mapiranje alat -> kategorija statusne linije (za sve postojeće alate, prilog po tipu i nepoznat alat).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryForTool, thinkingStatus, toolStatus } from './categories.js';

test('vrijeme, kalendar i podsjetnici', () => {
  assert.equal(categoryForTool('now', null), 'time');
  for (const name of ['list_events', 'find_free_time', 'create_event']) assert.equal(categoryForTool(name, null), 'calendar', name);
  for (const name of ['list_reminders', 'create_reminder']) assert.equal(categoryForTool(name, null), 'reminders', name);
});

test('web pretraga je jedna kategorija', () => {
  assert.equal(categoryForTool('web_search', null), 'web');
});

test('prilozi se mapiraju po tipu fajla, ne po nazivu alata', () => {
  for (const name of ['describe_attachment', 'read_rows', 'read_pages', 'search_attachment']) {
    assert.equal(categoryForTool(name, 'xlsx'), 'excel', name);
    assert.equal(categoryForTool(name, 'pdf'), 'pdf', name);
    assert.equal(categoryForTool(name, 'csv'), 'csv', name);
    assert.equal(categoryForTool(name, null), 'file', name);
  }
});

test('mail alati dobijaju kategoriju mail, a nepoznat alat generic', () => {
  assert.equal(categoryForTool('read_mail', null), 'mail');
  assert.equal(categoryForTool('calc', null), 'generic');
  assert.equal(categoryForTool('rm', null), 'generic');
});

test('događaji statusa sadrže samo type, kind i category', () => {
  assert.deepEqual(Object.keys(thinkingStatus()).sort(), ['kind', 'type']);
  assert.deepEqual(Object.keys(toolStatus('now', null)).sort(), ['category', 'kind', 'type']);
  assert.deepEqual(toolStatus('now', null), { type: 'status', kind: 'tool', category: 'time' });
});
