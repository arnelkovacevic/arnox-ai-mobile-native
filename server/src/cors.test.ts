import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corsHeaders } from './cors.js';

test('dozvoljeni origin dobija tačno svoju vrijednost, nikad *', () => {
  const h = corsHeaders('http://localhost:8081', ['http://localhost:8081']);
  assert.equal(h['Access-Control-Allow-Origin'], 'http://localhost:8081');
  assert.notEqual(h['Access-Control-Allow-Origin'], '*');
  assert.equal(h['Vary'], 'Origin');
});

test('nedozvoljeni ili nedostajući origin ne dobija CORS zaglavlja', () => {
  assert.deepEqual(corsHeaders('https://evil.example', ['http://localhost:8081']), {});
  assert.deepEqual(corsHeaders(undefined, ['http://localhost:8081']), {});
  assert.deepEqual(corsHeaders('http://localhost:8081', []), {});
});
