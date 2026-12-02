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

const TOKEN = 'c'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let logs: string[];

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return { ...loadConfig({ SERVER_TOKEN: TOKEN }), ...overrides };
}

async function start(cfg: ServerConfig, idleTimeoutMs?: number): Promise<void> {
  logs = [];
  const app = createApp({ accounts: AUTH.store,
    config: cfg,
    ollama: createOllamaClient(fake.url, 2000),
    log: (l) => logs.push(l),
    heartbeatMs: 60_000,
    idleTimeoutMs,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

// Parsira SSE tekst u niz { event, data } događaja.
function parseEvents(text: string): { event: string; data: Record<string, unknown> }[] {
  return text
    .split('\n\n')
    .filter((b) => b.trim() && !b.startsWith(':'))
    .map((block) => {
      const ev = /^event: (.*)$/m.exec(block)?.[1] ?? '';
      const data = /^data: (.*)$/m.exec(block)?.[1] ?? '{}';
      return { event: ev, data: JSON.parse(data) as Record<string, unknown> };
    });
}

const CHAT = { model: 'alfa:1b', messages: [{ role: 'user', content: 'zdravo' }] };

before(async () => {
  fake = await startFakeOllama();
});
after(async () => {
  await fake.close();
});

test('POST /chat bez tokena: 401, bez tokena s pogrešnim: 401', async () => {
  await start(config());
  try {
    const none = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(CHAT),
    });
    assert.equal(none.status, 401);
    const wrong = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nope' },
      body: JSON.stringify(CHAT),
    });
    assert.equal(wrong.status, 401);
  } finally {
    await stop();
  }
});

test('POST /chat: SSE tokeni i done, redovi preko chunkova spojeni', async () => {
  fake.setMode('chat-ok');
  await start(config());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
    assert.equal(res.headers.get('x-accel-buffering'), 'no');
    const events = parseEvents(await res.text());
    const tokens = events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
    assert.equal(tokens, 'Zdravo');
    const done = events.at(-1)!;
    assert.equal(done.event, 'done');
    assert.equal(done.data.model, 'alfa:1b');
    assert.equal(done.data.prompt_tokens, 7);
    assert.equal(done.data.completion_tokens, 2);
    assert.equal(done.data.done_reason, 'stop');
    assert.equal(done.data.eval_ms, null);
    // Sadržaj poruke ne ide u log.
    assert.ok(!logs.join('\n').includes('zdravo'));
    assert.ok(logs.some((l) => l.startsWith('POST /chat 200')));
  } finally {
    await stop();
  }
});

test('POST /chat: prosljeđuje model i poruke Ollami (stream: true)', async () => {
  fake.setMode('chat-ok');
  await start(config());
  try {
    const before = fake.chatBodies.length;
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ ...CHAT, options: { temperature: 0.2 } }),
    });
    await res.text();
    const sent = fake.chatBodies[before] as Record<string, unknown>;
    assert.equal(sent.model, 'alfa:1b');
    assert.equal(sent.stream, true);
    // Korisnikove opcije se spajaju sa zadanim (kontekst i dužina odgovora).
    assert.deepEqual(sent.options, { num_ctx: 8192, num_predict: 2048, temperature: 0.2 });
    // Razmišljanje je podrazumijevano isključeno.
    assert.equal(sent.think, false);
  } finally {
    await stop();
  }
});

test('POST /chat: nepostojeći model daje error model_not_found (bez HTTP greške)', async () => {
  fake.setMode('chat-missing');
  await start(config());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
    });
    assert.equal(res.status, 200);
    // Statusna linija ("razmišljam") može prethoditi grešci; provjeravamo samo grešku.
    const events = parseEvents(await res.text()).filter((e) => e.event !== 'status' && e.event !== 'job');
    assert.deepEqual(events, [{ event: 'error', data: { code: 'model_not_found', params: { model: 'alfa:1b' } } }]);
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('POST /chat: Ollama dolje daje error ollama_unavailable', async () => {
  fake.setMode('down');
  await start(config());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
    });
    const events = parseEvents(await res.text());
    assert.equal(events.at(-1)?.event, 'error');
    assert.equal(events.at(-1)?.data.code, 'ollama_unavailable');
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('POST /chat: neispravan zahtjev daje 400 bez vrijednosti poruke', async () => {
  await start(config());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'hacker', content: 'TAJNA-XYZ' }] }),
    });
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.ok(!text.includes('TAJNA-XYZ'));
    assert.equal(JSON.parse(text).field, 'messages.role');
  } finally {
    await stop();
  }
});

test('POST /chat: pogrešan Content-Type daje 415, nevalidan JSON 400', async () => {
  await start(config());
  try {
    const wrongType = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
    });
    assert.equal(wrongType.status, 415);
    const badJson = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: '{nije json',
    });
    assert.equal(badJson.status, 400);
  } finally {
    await stop();
  }
});

test('POST /chat: prekid klijenta prekida zahtjev prema Ollami', async () => {
  fake.setMode('chat-hang');
  const before = fake.chatAborted;
  await start(config(), 60_000);
  try {
    const controller = new AbortController();
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
      signal: controller.signal,
    });
    const reader = res.body!.getReader();
    await reader.read(); // stigao je prvi token
    controller.abort(); // klijent (Stop) prekida vezu
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(fake.chatAborted > before, 'Ollama zahtjev mora biti prekinut');
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('POST /chat: tajmaut bez novih tokena daje error timeout', async () => {
  fake.setMode('chat-hang');
  await start(config(), 150);
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify(CHAT),
    });
    const events = parseEvents(await res.text());
    assert.equal(events.at(-1)?.event, 'error');
    assert.equal(events.at(-1)?.data.code, 'timeout');
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

test('razmišljanje: thinking događaji idu klijentu, odgovor ostaje čist', async () => {
  fake.setMode('think-ok');
  await start(config());
  try {
    const res = await fetch(base + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ ...CHAT, think: true }),
    });
    const events = parseEvents(await res.text());
    const thinking = events.filter((e) => e.event === 'thinking').map((e) => e.data.text).join('');
    assert.equal(thinking, 'Razmišljam');
    const text = events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
    assert.equal(text, 'Zdravo');
    assert.equal(events.at(-1)?.event, 'done');
  } finally {
    await stop();
    fake.setMode('ok');
  }
});

