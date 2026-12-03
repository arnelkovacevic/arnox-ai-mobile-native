// Limit rezultata alata: veliki rezultat se skraćuje, mali ostaje isti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limitToolResult, RESULT_MAX_ITEMS, RESULT_MAX_TEXT_CHARS, RESULT_MAX_TOTAL_CHARS } from './result-limit.js';

test('mali rezultat ostaje isti (ista vrijednost, bez oznake)', () => {
  const small = { events: [{ title: 'Sastanak', start: '2026-12-03T10:00:00Z' }], count: 1 };
  assert.deepEqual(limitToolResult(small), small);
});

test('duga lista: najviše 10 stavki, oznaka i broj izostavljenih', () => {
  const big = { items: Array.from({ length: 50 }, (_, i) => ({ id: i })) };
  const out = limitToolResult(big) as { items: unknown[]; truncated: boolean; omitted_items: number };
  assert.equal(out.items.length, RESULT_MAX_ITEMS);
  assert.equal(out.truncated, true);
  assert.equal(out.omitted_items, 40);
});

test('predugačak tekst: skraćuje se na limit tekstualnog polja', () => {
  const out = limitToolResult({ body: 'x'.repeat(2000) }) as { body: string; truncated: boolean };
  assert.equal(out.body.length, RESULT_MAX_TEXT_CHARS);
  assert.equal(out.truncated, true);
});

test('ukupno preveliko (10 stavki sa dugim tekstovima): stane u ukupni limit', () => {
  const items = Array.from({ length: 10 }, () => ({ a: 'y'.repeat(500), b: 'z'.repeat(500), c: 'w'.repeat(500) }));
  const out = limitToolResult({ items });
  assert.ok(JSON.stringify(out).length <= RESULT_MAX_TOTAL_CHARS, 'rezultat prelazi ukupni limit');
  assert.equal((out as { truncated: boolean }).truncated, true);
});

test('nije objekat (npr. tekst): zamotava se u value i označava', () => {
  const out = limitToolResult('a'.repeat(900)) as { value: string; truncated: boolean };
  assert.equal(out.truncated, true);
  assert.equal(out.value.length, RESULT_MAX_TEXT_CHARS);
});
