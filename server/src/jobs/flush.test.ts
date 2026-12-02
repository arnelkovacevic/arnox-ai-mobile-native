// Periodični upis djelimičnog odgovora: prag 2000 ms ili 50 tokena.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldFlushPartial } from './flush.js';

test('upis se radi tek kad prođe 2 s ili 50 tokena', () => {
  assert.equal(shouldFlushPartial({ elapsedMs: 1999, tokenCount: 49 }), false);
  assert.equal(shouldFlushPartial({ elapsedMs: 2000, tokenCount: 0 }), true, 'prag vremena');
  assert.equal(shouldFlushPartial({ elapsedMs: 10, tokenCount: 50 }), true, 'prag tokena');
});
