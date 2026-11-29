import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from './rate-limit.js';

test('dozvoljava limit zahtjeva po prozoru pa blokira', () => {
  let now = 0;
  const rl = new RateLimiter(2, 60_000, () => now);
  assert.equal(rl.hit('1.2.3.4'), true);
  assert.equal(rl.hit('1.2.3.4'), true);
  assert.equal(rl.hit('1.2.3.4'), false);
});

test('prozor se resetuje nakon isteka', () => {
  let now = 0;
  const rl = new RateLimiter(1, 60_000, () => now);
  assert.equal(rl.hit('a'), true);
  assert.equal(rl.hit('a'), false);
  now = 60_000;
  assert.equal(rl.hit('a'), true);
});

test('limit je po IP-u', () => {
  const rl = new RateLimiter(1, 60_000, () => 0);
  assert.equal(rl.hit('a'), true);
  assert.equal(rl.hit('b'), true);
  assert.equal(rl.hit('a'), false);
});
