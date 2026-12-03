// Kalendar/podsjetnici: model ne smije tvrditi da je događaj upisan ako create_event nije uspješno pozvan.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { nowTool } from './tools/registry.js';
import type { Tool, ToolResult } from './tools/registry.js';
import { ACTION_NO_CALL_WARNING } from './tools/action-note.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
import type { FakeMode } from './test/fake-ollama.js';

const AUTH = testAuth();
const TOKEN = 'h'.repeat(48);

let fake: FakeOllama;
let server: Server;
let base: string;
// Da li create_event uspije kad ga alat stvarno pozove (simulira telefon dostupan/nedostupan).
let bridgeOk = true;

const createEventTool: Tool = {
  name: 'create_event',
  description: 'Upiši događaj u kalendar (test stub).',
  parameters: { type: 'object', properties: { title: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' } }, required: ['title', 'start', 'end'] },
  readOnly: false,
  requiresConfirmation: false,
  run(): ToolResult {
    return bridgeOk ? { ok: true, result: { created: true } } : { ok: false, error: 'unavailable' };
  },
};

before(async () => {
  fake = await startFakeOllama();
  const app = createApp({
    accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    tools: [createEventTool, nowTool],
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
});

async function ask(mode: FakeMode, content = 'Upiši event da pozovem doktora u 15h kod zubara.'): Promise<{ sse: string; done: Record<string, unknown> }> {
  fake.setMode(mode);
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    // Zadani upit je bez riječi iz CURRENT_QUESTION regexa (danas/sutra/sada...) da se ne miješa s web-pretraga logikom.
    body: JSON.stringify({ model: 'alfa:1b', tools: true, messages: [{ role: 'user', content }] }),
  });
  const sse = await res.text();
  const doneMatch = /event: done\ndata: (\{.*\})/.exec(sse);
  return { sse, done: doneMatch ? (JSON.parse(doneMatch[1]) as Record<string, unknown>) : {} };
}

test('model tvrdi upis bez poziva alata: dodaje se upozorenje', async () => {
  bridgeOk = true;
  const r = await ask('claims-calendar-no-call');
  assert.ok(r.sse.includes(ACTION_NO_CALL_WARNING.trim()), 'upozorenje mora biti u odgovoru');
  assert.equal(r.done.action_check, 'claimed_unverified');
});

test('model uspješno pozove create_event i potvrdi: bez upozorenja', async () => {
  bridgeOk = true;
  const r = await ask('tools-calendar-create');
  assert.ok(!r.sse.includes(ACTION_NO_CALL_WARNING.trim()), 'nema upozorenja kad je alat stvarno pozvan');
  assert.equal(r.done.action_check, undefined);
});

// Isti obrazac kao na uređaju: model prvo pozove 'now' (čime 'verifiedByTool' postaje true i tekst se ne zadržava
// zbog "aktuelnog pitanja"), pa poslije TVRDI da je upisao događaj a da nikad nije pozvao create_event.
test('model pozove now pa tvrdi upis bez create_event (isti obrazac kao na uređaju): upozorenje se ipak doda', async () => {
  bridgeOk = true;
  const r = await ask('tools-calendar-claim-after-now', 'Upiši event da pozovem doktora danas u 15h.');
  assert.ok(r.sse.includes(ACTION_NO_CALL_WARNING.trim()), 'upozorenje mora biti u odgovoru i kad je now pozvan prije toga');
  assert.equal(r.done.action_check, 'claimed_unverified');
});

