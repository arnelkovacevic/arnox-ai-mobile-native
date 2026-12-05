// Glas u tekst (ruta /voice/transcribe): sesija, provjera ulaza, odgovor, greške i logovi bez sadržaja.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { TranscribeError, type Transcriber } from './voice/transcribe.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';

const AUTH = testAuth();
const TOKEN = 'v'.repeat(48);
const AUDIO_B64 = Buffer.from('SNIMAK-TEST-BAJTOVI').toString('base64');
const TAJNI_TEKST = 'tajna recenica iz govora';

let fake: FakeOllama;
let server: Server;
let base: string;
let logs: string[];
let received: { bytes: number; mime: string } | null;
let mode: 'ok' | 'unavailable' | 'timeout';

const transcriber: Transcriber = {
  async transcribe(audio, mime) {
    received = { bytes: audio.length, mime };
    if (mode === 'unavailable') throw new TranscribeError('unavailable');
    if (mode === 'timeout') throw new TranscribeError('timeout');
    return TAJNI_TEKST;
  },
};

async function start(withTranscriber: boolean): Promise<void> {
  logs = [];
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: (l) => logs.push(l),
    heartbeatMs: 60_000,
    tools: [],
    transcriber: withTranscriber ? transcriber : undefined,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function transcribe(payload: unknown, token = AUTH.token): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + '/voice/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

before(async () => {
  fake = await startFakeOllama();
  mode = 'ok';
});

after(async () => {
  await fake.close();
});

test('bez sesije: 401; sa sesijom snimak se prepisuje i vraća se tekst', async () => {
  await start(true);
  try {
    const anon = await fetch(base + '/voice/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(anon.status, 401);
    received = null;
    const ok = await transcribe({ data: AUDIO_B64, mime: 'audio/mp4' });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { text: TAJNI_TEKST });
    assert.deepEqual(received, { bytes: Buffer.from('SNIMAK-TEST-BAJTOVI').length, mime: 'audio/mp4' });
  } finally {
    await stop();
  }
});

test('loši ulaz: nepoznat tip 415, loš base64 400, bez polja 400', async () => {
  await start(true);
  try {
    assert.equal((await transcribe({ data: AUDIO_B64, mime: 'text/plain' })).status, 415);
    const bad = await transcribe({ data: 'nije***base64', mime: 'audio/mp4' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error, 'bad_data');
    assert.equal((await transcribe({ mime: 'audio/mp4' })).status, 400);
  } finally {
    await stop();
  }
});

test('greške prepisivanja: nedostupno 503, rok 504; bez prepisivača 503', async () => {
  await start(true);
  try {
    mode = 'unavailable';
    const u = await transcribe({ data: AUDIO_B64, mime: 'audio/mp4' });
    assert.equal(u.status, 503);
    assert.deepEqual(u.body, { error: 'voice_unavailable' });
    mode = 'timeout';
    const t = await transcribe({ data: AUDIO_B64, mime: 'audio/mp4' });
    assert.equal(t.status, 504);
    assert.deepEqual(t.body, { error: 'voice_timeout' });
  } finally {
    mode = 'ok';
    await stop();
  }
  await start(false);
  try {
    const none = await transcribe({ data: AUDIO_B64, mime: 'audio/mp4' });
    assert.equal(none.status, 503);
    assert.deepEqual(none.body, { error: 'voice_unavailable' });
  } finally {
    await stop();
  }
});

test('u logu nema sadržaja govora, samo broj bajtova i vrijeme', async () => {
  await start(true);
  try {
    await transcribe({ data: AUDIO_B64, mime: 'audio/mp4' });
    const line = logs.find((l) => l.startsWith('VOICE ok'));
    assert.ok(line, 'mora postojati red u logu');
    assert.ok(!logs.join('\n').includes(TAJNI_TEKST), 'tekst govora ne smije u log');
    assert.match(line!, /bytes=\d+ ms=\d+/);
  } finally {
    await stop();
  }
});

// Stanje glasa (za Postavke): da li je prepisivanje spremno, bez putanja na disku.
test('stanje glasa: spremno samo kad postoje prepisivač i model', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'arnox-voice-status-'));
  const modelFile = join(dir, 'ggml-test.bin');
  writeFileSync(modelFile, 'model');
  const cfg = { ...loadConfig({ SERVER_TOKEN: TOKEN }), voiceModelPath: modelFile };
  const app = createApp({
    accounts: AUTH.store,
    config: cfg,
    ollama: createOllamaClient(fake.url, 2000),
    log: () => undefined,
    heartbeatMs: 60_000,
    tools: [],
    transcriber,
  });
  const srv = createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const b = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const res = await fetch(b + '/voice/status', { headers: { Authorization: `Bearer ${AUTH.token}` } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.deepEqual(body, { available: true, engine: 'whisper.cpp', model: 'ggml-test.bin', languages: 'auto' });
    assert.ok(!JSON.stringify(body).includes(dir), 'putanja na disku ne smije izaći iz servera');
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
