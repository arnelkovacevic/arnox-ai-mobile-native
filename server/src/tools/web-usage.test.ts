import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dayKey, monthKey, WebUsage } from './web-usage.js';

function tempFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'web-usage-')), 'web-usage.json');
}

test('brojač broji pozive i pamti ih u fajlu (preživljava restart)', () => {
  const path = tempFile();
  const day = new Date(2026, 11, 10, 12, 0, 0);
  const a = new WebUsage(path, () => day);
  a.record();
  a.record();
  assert.deepEqual(a.snapshot(), { month: '2026-12', searches: 2, since: '2026-12-10' });
  // Novi objekat (kao poslije restarta) čita isti fajl.
  const b = new WebUsage(path, () => day);
  assert.equal(b.snapshot().searches, 2);
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).searches, 2);
});

test('novi mjesec resetuje brojač', () => {
  const path = tempFile();
  let now = new Date(2026, 10, 30, 23, 0, 0);
  const u = new WebUsage(path, () => now);
  u.record();
  u.record();
  now = new Date(2026, 11, 1, 0, 5, 0);
  assert.deepEqual(u.snapshot(), { month: '2026-12', searches: 0, since: null });
  u.record();
  assert.equal(u.snapshot().searches, 1);
  // Datum početka je dan prvog poziva u novom mjesecu.
  assert.equal(u.snapshot().since, '2026-12-01');
});

test('neispravan ili nepostojeći fajl znači nula poziva (ne ruši server)', () => {
  const path = tempFile();
  const day = new Date(2026, 11, 10);
  assert.equal(new WebUsage(path, () => day).snapshot().searches, 0);
  writeFileSync(path, '{ nije json');
  assert.equal(new WebUsage(path, () => day).snapshot().searches, 0);
  writeFileSync(path, JSON.stringify({ month: '2026-12', searches: -4 }));
  assert.equal(new WebUsage(path, () => day).snapshot().searches, 0);
});

test('ključ mjeseca je GGGG-MM', () => {
  assert.equal(monthKey(new Date(2026, 0, 5)), '2026-01');
  assert.equal(monthKey(new Date(2026, 11, 31)), '2026-12');
});

test('datum početka brojanja: dan prvog poziva, čuva se u fajlu', () => {
  assert.equal(dayKey(new Date(2026, 11, 7)), '2026-12-07');
  const path = tempFile();
  const first = new WebUsage(path, () => new Date(2026, 11, 3, 9, 0, 0));
  first.record();
  const later = new WebUsage(path, () => new Date(2026, 11, 20, 9, 0, 0));
  later.record();
  assert.equal(later.snapshot().since, '2026-12-03');
});
