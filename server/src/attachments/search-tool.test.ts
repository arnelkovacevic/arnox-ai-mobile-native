// Alat search_attachment: ograničen na zadane priloge vlasnika, tvrde granice i poruke bez priloga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentStore } from './store.js';
import { ATTACHMENT_RESULT_MAX_CHARS, createSearchAttachmentTool } from './search-tool.js';

const OWNER = 1;
const META = { ownerId: OWNER, kind: 'pdf' as const, name: 'A.pdf', size: 1, units: 2, summary: {} };

function setup() {
  const s = new AttachmentStore(':memory:');
  const a = s.insert(META, [
    { locator: 'str. 1', text: 'Budzet za kvartal: prihodi 12500 KM.' },
    { locator: 'str. 2', text: 'Recept za palacinke i palacinke.' },
  ], []);
  const b = s.insert({ ...META, kind: 'csv', name: 'B.csv', units: 1 }, [{ locator: 'red 2', text: 'red 2: grad: Mostar' }], []);
  return { s, a, b };
}

test('pretraga ograničena na zadani prilog i broj stranice u rezultatu', () => {
  const { s, a, b } = setup();
  const tool = createSearchAttachmentTool(s, OWNER, [a, b], () => {});
  const r = tool.run({ query: 'palacinke', attachment_id: a }) as { ok: boolean; result: { results: { mjesto: string; prilog: string }[] } };
  assert.equal(r.ok, true);
  assert.equal(r.result.results[0].mjesto, 'str. 2');
  assert.equal(r.result.results[0].prilog, 'A.pdf');
  s.close();
});

test('nevažeći attachment_id (npr. "None") ne ruši pretragu: traži se kroz sve priloge uz napomenu', () => {
  const { s, a, b } = setup();
  const tool = createSearchAttachmentTool(s, OWNER, [a, b], () => {});
  const r = tool.run({ query: 'palacinke', attachment_id: 'None' }) as { ok: boolean; result: { results: unknown[]; napomena?: string } };
  assert.equal(r.ok, true);
  assert.equal(r.result.results.length, 1);
  assert.match(r.result.napomena ?? '', /pretraga je kroz sve priloge/);
  s.close();
});

test('prazna ili predugačka pretraga je greška; top_k je najviše 5', () => {
  const { s, a } = setup();
  const tool = createSearchAttachmentTool(s, OWNER, [a], () => {});
  assert.equal(tool.run({ query: '   ' }).ok, false);
  assert.equal(tool.run({ query: 'x'.repeat(201) }).ok, false);
  assert.equal(tool.run({ query: 'kvartal', top_k: 99 }).ok, true);
  s.close();
});

test('bez priloga u razgovoru: prazan rezultat sa napomenom', () => {
  const { s } = setup();
  const tool = createSearchAttachmentTool(s, OWNER, [], () => {});
  const r = tool.run({ query: 'bilo sta' }) as { ok: boolean; result: { results: unknown[]; note: string } };
  assert.equal(r.ok, true);
  assert.equal(r.result.results.length, 0);
  assert.match(r.result.note, /nema priloga/);
  s.close();
});

test('tuđi prilog se ne pretražuje, ni kad je id u listi razgovora', () => {
  const { s, a } = setup();
  const tool = createSearchAttachmentTool(s, 2, [a], () => {});
  const r = tool.run({ query: 'palacinke' }) as { ok: boolean; result: { results: unknown[] } };
  assert.equal(r.ok, true);
  assert.equal(r.result.results.length, 0);
  s.close();
});

test('ukupan tekst rezultata ostaje u granici od 4000 znakova', () => {
  const s = new AttachmentStore(':memory:');
  const long = 'rijec '.repeat(400);
  const a = s.insert({ ...META, name: 'L.pdf', units: 5 }, [1, 2, 3, 4, 5].map((n) => ({ locator: `str. ${n}`, text: long })), []);
  const tool = createSearchAttachmentTool(s, OWNER, [a], () => {});
  const r = tool.run({ query: 'rijec' }) as { result: { results: { tekst: string }[] } };
  const total = r.result.results.reduce((sum, x) => sum + x.tekst.length, 0);
  assert.ok(total <= ATTACHMENT_RESULT_MAX_CHARS, `ukupno ${total}`);
  s.close();
});
