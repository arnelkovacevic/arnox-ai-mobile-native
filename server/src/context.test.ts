import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateTokensOf, trimHistory } from './context.js';

const msg = (role: 'user' | 'assistant', n: number, size = 300) => ({ role, content: `${role}${n} ` + 'x'.repeat(size) });

test('procjena: znakovi / 3, zaokruženo naviše', () => {
  assert.equal(estimateTokensOf('abc'), 1);
  assert.equal(estimateTokensOf('abcd'), 2);
});

test('sistemska poruka se uvijek zadržava i ne troši budžet istorije', () => {
  const sys = { role: 'system' as const, content: 'Ti si asistent.' };
  const history = Array.from({ length: 40 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', i));
  const res = trimHistory([sys, ...history], 2500);
  assert.equal(res.messages[0].content, sys.content);
  assert.ok(res.dropped > 0);
});

test('budžet se poštuje i zadržava se najnovija istorija bez rupa', () => {
  const history = Array.from({ length: 40 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', i));
  const res = trimHistory(history, 2500);
  const used = res.messages.reduce((sum, m) => sum + estimateTokensOf(m.content), 0);
  assert.ok(used <= 2500, `iskorišteno ${used}`);
  assert.equal(res.dropped + res.messages.length, 40);
  // Zadržani su zadnji (kontinuirani sufiks): posljednja poruka je ista.
  assert.equal(res.messages.at(-1)?.content, history.at(-1)?.content);
  assert.deepEqual(res.messages, history.slice(history.length - res.messages.length));
});

test('trenutna korisnička poruka se zadržava čak i ako sama prelazi budžet', () => {
  const big = { role: 'user' as const, content: 'y'.repeat(30000) };
  const res = trimHistory([msg('user', 1), msg('assistant', 2), big], 100);
  assert.equal(res.messages.length, 1);
  assert.equal(res.messages[0].content, big.content);
  assert.equal(res.dropped, 2);
});

test('kad sve stane, nema izbacivanja', () => {
  const res = trimHistory([msg('user', 1, 10), msg('assistant', 2, 10)], 2500);
  assert.equal(res.dropped, 0);
  assert.equal(res.messages.length, 2);
});

test('ulazni niz se ne mijenja', () => {
  const history = Array.from({ length: 30 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', i));
  const copy = JSON.stringify(history);
  trimHistory(history, 500);
  assert.equal(JSON.stringify(history), copy);
});
