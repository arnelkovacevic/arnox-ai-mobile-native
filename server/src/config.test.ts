import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from './config.js';

const GOOD_TOKEN = 'a'.repeat(40);

test('kratak token se odbija bez ispisa tokena', () => {
  assert.throws(() => loadConfig({ SERVER_TOKEN: 'kratak-123' }), (err: Error) => {
    assert.match(err.message, /najmanje 32 znakova/);
    assert.ok(!err.message.includes('kratak-123'));
    return true;
  });
});

test('prazan token se odbija', () => {
  assert.throws(() => loadConfig({ SERVER_TOKEN: '' }));
  assert.throws(() => loadConfig({}));
});

test('zadane vrijednosti: loopback, 8787, prazan CORS, limit 60/min, 16 KiB', () => {
  const cfg = loadConfig({ SERVER_TOKEN: GOOD_TOKEN });
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(cfg.port, 8787);
  assert.deepEqual(cfg.corsOrigins, []);
  assert.equal(cfg.rateLimitPerMinute, 60);
  assert.equal(cfg.maxBodyBytes, 16384);
});

test('CORS "*" se odbija', () => {
  assert.throws(() => loadConfig({ SERVER_TOKEN: GOOD_TOKEN, CORS_ORIGINS: '*' }), /ne smije sadržavati/);
});

test('CORS origin s putanjom se odbija', () => {
  assert.throws(() =>
    loadConfig({ SERVER_TOKEN: GOOD_TOKEN, CORS_ORIGINS: 'http://localhost:8081/app' })
  );
});

test('CORS origin se normalizuje na scheme+host+port', () => {
  const cfg = loadConfig({
    SERVER_TOKEN: GOOD_TOKEN,
    CORS_ORIGINS: ' http://localhost:8081 , https://example.org ',
  });
  assert.deepEqual(cfg.corsOrigins, ['http://localhost:8081', 'https://example.org']);
});

test('neispravan PORT i limit se odbijaju', () => {
  assert.throws(() => loadConfig({ SERVER_TOKEN: GOOD_TOKEN, PORT: '70000' }));
  assert.throws(() => loadConfig({ SERVER_TOKEN: GOOD_TOKEN, PORT: 'abc' }));
  assert.throws(() => loadConfig({ SERVER_TOKEN: GOOD_TOKEN, RATE_LIMIT_PER_MINUTE: '0' }));
});
