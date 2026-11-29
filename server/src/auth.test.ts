import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAuthorized } from './auth.js';

const TOKEN = 'x'.repeat(40);

test('ispravan Bearer token prolazi', () => {
  assert.equal(isAuthorized(`Bearer ${TOKEN}`, TOKEN), true);
});

test('pogrešan token (iste i različite dužine) se odbija', () => {
  assert.equal(isAuthorized(`Bearer ${'y'.repeat(40)}`, TOKEN), false);
  assert.equal(isAuthorized('Bearer abc', TOKEN), false);
  assert.equal(isAuthorized(`Bearer ${TOKEN}x`, TOKEN), false);
});

test('nedostajući ili pogrešan format zaglavlja se odbija', () => {
  assert.equal(isAuthorized(undefined, TOKEN), false);
  assert.equal(isAuthorized('', TOKEN), false);
  assert.equal(isAuthorized(TOKEN, TOKEN), false);
  assert.equal(isAuthorized(`Basic ${TOKEN}`, TOKEN), false);
  assert.equal(isAuthorized(`Bearer  ${TOKEN}`, TOKEN), false);
  assert.equal(isAuthorized(`Bearer ${TOKEN} extra`, TOKEN), false);
});
