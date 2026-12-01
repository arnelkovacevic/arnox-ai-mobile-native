// Alati describe_attachment, read_rows i read_pages: vlasništvo, granice (redovi, stranice, znakovi), greške po vrsti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentStore, type UnitRow } from './store.js';
import { createAttachmentReadTools, DESCRIBE_MAX_CHARS, READ_MAX_CHARS, READ_MAX_ROWS } from './read-tools.js';
import type { Tool } from '../tools/registry.js';

const OWNER = 1;

function tool(tools: Tool[], name: string): Tool {
  const t = tools.find((x) => x.name === name);
  assert.ok(t, name);
  return t;
}

function setup() {
  const s = new AttachmentStore(':memory:');
  const xlsxUnits: UnitRow[] = Array.from({ length: 120 }, (_, i) => ({ sheet: 'Plan', n: i + 1, text: `red ${i + 1} vrijednost` }));
  const x = s.insert(
    { ownerId: OWNER, kind: 'xlsx', name: 'plan.xlsx', size: 1, units: 120, summary: { sheets: [{ name: 'Plan', rows: 120, columns: ['ime'], first5: ['a', 'b'] }] } },
    [],
    xlsxUnits
  );
  const pdfUnits: UnitRow[] = Array.from({ length: 6 }, (_, i) => ({ sheet: '', n: i + 1, text: `stranica ${i + 1} ` + 'tekst '.repeat(200) }));
  const p = s.insert({ ownerId: OWNER, kind: 'pdf', name: 'doc.pdf', size: 1, units: 6, summary: { pages: 6, firstText: 'Uvod u dokument' } }, [], pdfUnits);
  const c = s.insert(
    { ownerId: OWNER, kind: 'csv', name: 'data.csv', size: 1, units: 2, summary: { columns: ['ime', 'grad'], rows: 2, first5: ['Ana | Mostar'] } },
    [],
    [
      { sheet: '', n: 2, text: 'Ana | Mostar' },
      { sheet: '', n: 3, text: 'Ivo | Tuzla' },
    ]
  );
  return { s, x, p, c, tools: createAttachmentReadTools(s, OWNER, () => {}) };
}

test('describe: vraća vrstu, listove i prvih 5 redova, u granici od 2000 znakova', () => {
  const { s, x, tools } = setup();
  const r = tool(tools, 'describe_attachment').run({ attachment_id: x }) as { ok: boolean; result: { opis: string } };
  assert.equal(r.ok, true);
  assert.match(r.result.opis, /List "Plan": 120 redova/);
  assert.ok(r.result.opis.length <= DESCRIBE_MAX_CHARS);
  s.close();
});

test('read_rows: najviše 50 redova po pozivu i traži se red po red', () => {
  const { s, x, tools } = setup();
  const r = tool(tools, 'read_rows').run({ attachment_id: x, sheet: 'Plan', from: 1, to: 120 }) as {
    ok: boolean;
    result: { prikazano: number; napomena?: string };
  };
  assert.equal(r.ok, true);
  assert.equal(r.result.prikazano, READ_MAX_ROWS);
  assert.match(r.result.napomena ?? '', /prikazano do 50/);
  s.close();
});

test('read_rows: podrazumijeva prvi list i poštuje 4000 znakova', () => {
  const { s, x, tools } = setup();
  const r = tool(tools, 'read_rows').run({ attachment_id: x, from: 10, to: 12 }) as { ok: boolean; result: { redovi: string } };
  assert.equal(r.ok, true);
  assert.match(r.result.redovi, /red 10: red 10 vrijednost/);
  assert.ok(r.result.redovi.length <= READ_MAX_CHARS);
  s.close();
});

test('read_rows: nepostojeći list i PDF daju grešku, a CSV radi bez lista', () => {
  const { s, p, c, x, tools } = setup();
  const readRows = tool(tools, 'read_rows');
  assert.equal(readRows.run({ attachment_id: x, sheet: 'Nema', from: 1, to: 2 }).ok, false);
  assert.equal(readRows.run({ attachment_id: p, from: 1, to: 2 }).ok, false);
  const csv = readRows.run({ attachment_id: c, from: 2, to: 3 }) as { ok: boolean; result: { redovi: string } };
  assert.equal(csv.ok, true);
  assert.match(csv.result.redovi, /red 2: Ana \| Mostar/);
  s.close();
});

test('read_pages: najviše 3 stranice po pozivu, traži se opseg, CSV i XLSX se odbijaju', () => {
  const { s, p, c, x, tools } = setup();
  const readPages = tool(tools, 'read_pages');
  const r = readPages.run({ attachment_id: p, from: 1, to: 6 }) as { ok: boolean; result: { stranice: string; prikazano: number; napomena?: string } };
  assert.equal(r.ok, true);
  assert.ok(r.result.prikazano <= 3);
  assert.ok(r.result.stranice.length <= READ_MAX_CHARS);
  assert.match(r.result.napomena ?? '', /prikazano do 3/);
  assert.equal(readPages.run({ attachment_id: c, from: 1, to: 2 }).ok, false);
  assert.equal(readPages.run({ attachment_id: x, from: 1, to: 2 }).ok, false);
  s.close();
});

test('tuđi prilog: sva tri alata daju not_found, bez obzira na argumente', () => {
  const { s, x, p, tools } = setup();
  const other = createAttachmentReadTools(s, OWNER + 1, () => {});
  assert.deepEqual(tool(other, 'describe_attachment').run({ attachment_id: x }), { ok: false, error: 'not_found' });
  assert.deepEqual(tool(other, 'read_rows').run({ attachment_id: x, from: 1, to: 2 }), { ok: false, error: 'not_found' });
  assert.deepEqual(tool(other, 'read_pages').run({ attachment_id: p, from: 1, to: 2 }), { ok: false, error: 'not_found' });
  s.close();
});

test('loši argumenti: nije broj, from posle to, ili nedostaje id', () => {
  const { s, x, tools } = setup();
  const readRows = tool(tools, 'read_rows');
  assert.equal(readRows.run({ attachment_id: 'None', from: 1, to: 2 }).ok, false);
  assert.equal(readRows.run({ attachment_id: x, from: 5, to: 2 }).ok, false);
  assert.equal(tool(tools, 'describe_attachment').run({}).ok, false);
  s.close();
});
