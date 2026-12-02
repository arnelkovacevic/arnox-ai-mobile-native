// Red odgovora: najviše dva istovremeno, po jedan po korisniku, redoslijed dolaska, otkazivanje u redu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatQueue } from './queue.js';

test('red: dva posla rade odmah, treći čeka i kreće tek kad se jedan oslobodi', async () => {
  const q = new ChatQueue(2);
  const a = await q.acquire(1);
  const b = await q.acquire(2);
  assert.equal(a.queued, false);
  assert.equal(b.queued, false);
  let queuedFired = false;
  const pending = q.acquire(3, undefined, () => {
    queuedFired = true;
  });
  assert.equal(queuedFired, true, 'onQueued se poziva odmah kad mora da čeka');
  assert.equal(q.waitingCount(), 1);
  a.release();
  const c = await pending;
  assert.equal(c.queued, true);
  assert.equal(q.activeCount(), 2);
  b.release();
  c.release();
  assert.equal(q.activeCount(), 0);
});

test('red: po korisniku samo jedan posao istovremeno', async () => {
  const q = new ChatQueue(2);
  const first = await q.acquire(7);
  let waited = false;
  const second = q.acquire(7, undefined, () => {
    waited = true;
  });
  assert.equal(waited, true, 'drugi posao istog korisnika čeka, iako ima mjesta globalno');
  first.release();
  const s = await second;
  assert.equal(s.queued, true);
  s.release();
});

test('red: release je idempotentan (drugi poziv ništa ne mijenja)', async () => {
  const q = new ChatQueue(2);
  const a = await q.acquire(1);
  a.release();
  a.release();
  assert.equal(q.activeCount(), 0);
});

test('red: prekid signala dok posao čeka skida ga iz reda', async () => {
  const q = new ChatQueue(1);
  const busy = await q.acquire(1);
  const controller = new AbortController();
  const waiting = q.acquire(2, controller.signal);
  assert.equal(q.waitingCount(), 1);
  controller.abort();
  await assert.rejects(waiting);
  assert.equal(q.waitingCount(), 0);
  busy.release();
});
