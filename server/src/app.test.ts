import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig, type ServerConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'k'.repeat(48);
const ORIGIN = 'http://localhost:8081';

let fake: FakeOllama;
let server: Server;
let base: string;
let logs: string[];

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return { ...loadConfig({ SERVER_TOKEN: TOKEN, CORS_ORIGINS: ORIGIN }), ...overrides };
}

async function start(cfg: ServerConfig): Promise<void> {
  logs = [];
  const app = createApp({ accounts: AUTH.store,
    config: cfg,
    ollama: createOllamaClient(fake.url, 2000),
    log: (line) => logs.push(line),
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

before(async () => {
  fake = await startFakeOllama();
});

after(async () => {
  await fake.close();
});

test('zaštićene rute i nepoznate putanje traže sesiju (401); /health je javan', async () => {
  await start(config());
  try {
    // /health je javan (bez sadržaja razgovora), pa mu token nije potreban.
    assert.equal((await fetch(base + '/health')).status, 200);
    for (const path of ['/models', '/nepostoji', '/auth/me']) {
      const res = await fetch(base + path);
      assert.equal(res.status, 401, path);
      assert.equal(res.headers.get('www-authenticate'), 'Bearer');
      assert.deepEqual(await res.json(), { error: 'unauthorized' });
    }
    // SERVER_TOKEN ne prolazi kao sesija.
    const server = await fetch(base + '/models', { headers: { Authorization: `Bearer ${TOKEN}` } });
    assert.equal(server.status, 401);
  } finally {
    await stop();
  }
});


test('/health sa tokenom vraća verziju API-ja i status Ollame', async () => {
  fake.setMode('ok');
  await start(config());
  try {
    const res = await fetch(base + '/health', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await res.json(), {
      status: 'ok',
      api_version: '1',
      ollama: { reachable: true, version: '0.0.0-test' },
    });
  } finally {
    await stop();
  }
});

test('/health kad je Ollama dolje: 200 sa reachable=false', async () => {
  fake.setMode('down');
  await start(config());
  try {
    const res = await fetch(base + '/health', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ollama: { reachable: boolean } };
    assert.equal(body.ollama.reachable, false);
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('/models vraća modele sa supports_tools i supports_vision', async () => {
  fake.setMode('ok');
  await start(config());
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { models: Array<Record<string, unknown>> };
    assert.equal(body.models.length, 2);
    const alfa = body.models.find((m) => m.name === 'alfa:1b')!;
    const beta = body.models.find((m) => m.name === 'beta:2b')!;
    assert.equal(alfa.supports_tools, true);
    assert.equal(alfa.supports_vision, false);
    assert.equal(alfa.supports_thinking, true);
    assert.equal(beta.supports_thinking, false);
    assert.equal(beta.supports_tools, false);
    assert.equal(beta.supports_vision, true);
    assert.equal(alfa.capabilities_known, true);
    assert.equal(alfa.parameter_size, '1B');
  } finally {
    await stop();
  }
});

test('/models/info vraća sažetak modela bez template-a i modelfile-a', async () => {
  fake.setMode('ok');
  await start(config());
  try {
    const res = await fetch(base + '/models/info?name=alfa%3A1b', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes('TAJNI'), 'template, modelfile i parametri ne smiju izaći iz servera');
    const body = JSON.parse(text) as Record<string, unknown>;
    assert.deepEqual(body, {
      name: 'alfa:1b',
      family: 'alfa',
      parameter_size: '1B',
      quantization_level: 'Q4_K_M',
      context_length: 8192,
      capabilities: ['completion', 'tools', 'thinking'],
    });
  } finally {
    await stop();
  }
});

test('/models/info: nepoznat model 404, bez naziva 400, bez sesije 401', async () => {
  fake.setMode('ok');
  await start(config());
  try {
    const missing = await fetch(base + '/models/info?name=nema%3A1b', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'model_not_found' });
    const empty = await fetch(base + '/models/info', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(empty.status, 400);
    assert.deepEqual(await empty.json(), { error: 'invalid_model' });
    const anon = await fetch(base + '/models/info?name=alfa%3A1b');
    assert.equal(anon.status, 401);
  } finally {
    await stop();
  }
});

test('/models/info kad Ollama padne: 503 (ne keširaj grešku)', async () => {
  fake.setMode('show-fails');
  await start(config());
  try {
    const res = await fetch(base + '/models/info?name=alfa%3A1b', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'ollama_unavailable' });
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('/models kad Ollama nije dostupna: 503', async () => {
  fake.setMode('down');
  await start(config());
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'ollama_unavailable' });
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('/models: ako /api/show padne, model ostaje s capabilities_known=false', async () => {
  fake.setMode('show-fails');
  await start(config());
  try {
    const res = await fetch(base + '/models', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { models: Array<Record<string, unknown>> };
    assert.equal(body.models.length, 2);
    assert.ok(body.models.every((m) => m.capabilities_known === false));
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('POST na /models i /health se odbija (405), veliko tijelo na /chat se odbija (413)', async () => {
  await start(config({ chatMaxBodyBytes: 1024 }));
  try {
    const post = await fetch(base + '/models', {
      method: 'POST',
      headers: { Authorization: `Bearer ${AUTH.token}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');

    const bigChat = await fetch(base + '/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${AUTH.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'x'.repeat(5000) }] }),
    });
    assert.equal(bigChat.status, 413);
  } finally {
    await stop();
  }
});

test('CORS: dozvoljeni origin dobija zaglavlja, preflight 204; nepoznat origin 403', async () => {
  await start(config());
  try {
    const ok = await fetch(base + '/health', {
      headers: { Authorization: `Bearer ${AUTH.token}`, Origin: ORIGIN },
    });
    assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);

    const pre = await fetch(base + '/health', { method: 'OPTIONS', headers: { Origin: ORIGIN } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);

    const evil = await fetch(base + '/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(evil.status, 403);
    assert.equal(evil.headers.get('access-control-allow-origin'), null);

    const anyStar = await fetch(base + '/health', {
      headers: { Authorization: `Bearer ${AUTH.token}`, Origin: 'https://evil.example' },
    });
    assert.equal(anyStar.headers.get('access-control-allow-origin'), null);
  } finally {
    await stop();
  }
});

test('rate limit: iza limita odgovor je 429 s Retry-After', async () => {
  await start(config({ rateLimitPerMinute: 2 }));
  try {
    const h = { Authorization: `Bearer ${AUTH.token}` };
    assert.equal((await fetch(base + '/health', { headers: h })).status, 200);
    assert.equal((await fetch(base + '/health', { headers: h })).status, 200);
    const third = await fetch(base + '/health', { headers: h });
    assert.equal(third.status, 429);
    assert.equal(third.headers.get('retry-after'), '60');
  } finally {
    await stop();
  }
});

test('logovi sadrže metodu, putanju i status, ali ne upit ni token', async () => {
  await start(config());
  try {
    await fetch(base + '/models?secret=TAJNA-VRIJEDNOST', {
      headers: { Authorization: `Bearer ${AUTH.token}` },
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(logs.some((l) => l.startsWith('GET /models 200')));
    const joined = logs.join('\n');
    assert.ok(!joined.includes('TAJNA-VRIJEDNOST'));
    assert.ok(!joined.includes(TOKEN));
  } finally {
    await stop();
  }
});

test('Ollama klijent odbija adresu koja nije loopback', () => {
  assert.throws(() => createOllamaClient('http://192.168.1.10:11434'), /loopback/);
  assert.throws(() => createOllamaClient('https://example.com'), /loopback/);
});

test('/ping je javan i vraća samo identitet servera i verziju', async () => {
  await start(config());
  try {
    // Bez tokena: aplikacija to koristi prije prijave.
    const res = await fetch(base + '/ping');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = (await res.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), ['app', 'version']);
    assert.equal(body.app, 'arnox');
    assert.equal(typeof body.version, 'string');
    // Ostale rute i dalje traže sesiju.
    assert.equal((await fetch(base + '/models')).status, 401);
  } finally {
    await stop();
  }
});
