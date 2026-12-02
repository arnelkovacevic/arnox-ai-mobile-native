// Ograničenje po IP-u: obični zahtjevi su ograničeni, a most kalendara (dugi poll) nije.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();

test('limit: obični zahtjevi se ograničavaju, a /calendar/requests ne troši limit', async () => {
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: 'f'.repeat(48), RATE_LIMIT_PER_MINUTE: '2' }) },
    ollama: createOllamaClient('http://127.0.0.1:1', 300),
    log: () => {},
  });
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    // Obični zahtjevi: treći prelazi limit od 2 po minuti.
    assert.equal((await fetch(`${base}/ping`)).status, 200);
    assert.equal((await fetch(`${base}/ping`)).status, 200);
    assert.equal((await fetch(`${base}/ping`)).status, 429);
    // Most kalendara: više od limita, a nikad 429 (401 bez sesije je očekivan odgovor).
    for (let i = 0; i < 5; i++) {
      assert.notEqual((await fetch(`${base}/calendar/requests`)).status, 429, `poziv ${i}`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
