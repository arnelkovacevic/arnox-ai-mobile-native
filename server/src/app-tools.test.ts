import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, TOOL_NOTE } from './app.js';
import { loadConfig, type ServerConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { defaultTools, type Tool } from './tools/registry.js';
import { ConfirmRegistry } from './tools/confirm.js';
import { startFakeOllama, type FakeOllama, type FakeMode } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'd'.repeat(48);
let fake: FakeOllama;
let server: Server;
let base: string;
let logs: string[];
let confirms: ConfirmRegistry;

function config(): ServerConfig {
  return { ...loadConfig({ SERVER_TOKEN: TOKEN }) };
}

async function start(tools?: Tool[]): Promise<void> {
  logs = [];
  confirms = new ConfirmRegistry();
  const app = createApp({ accounts: AUTH.store,
    config: config(),
    ollama: createOllamaClient(fake.url, 2000),
    log: (l) => logs.push(l),
    heartbeatMs: 60_000,
    tools,
    confirms,
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop(): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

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

async function chat(model: string, extra: Record<string, unknown> = {}): Promise<Response> {
  return fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Koliko je 17 * 23?' }], ...extra }),
  });
}

before(async () => {
  fake = await startFakeOllama();
});
after(async () => {
  await fake.close();
});

function setMode(m: FakeMode) {
  fake.setMode(m);
}

test('bez tools: model ne dobija alate i nema tool događaja', async () => {
  setMode('ok');
  await start();
  try {
    const before = fake.chatBodies.length;
    const events = parseEvents(await (await chat('alfa:1b')).text());
    const sent = fake.chatBodies[before] as { tools?: unknown };
    assert.equal(sent.tools, undefined);
    assert.ok(!events.some((e) => e.event.startsWith('tool_') || e.event === 'confirm_required'));
  } finally {
    await stop();
  }
});

test('tools: alat calc se izvršava, rezultat se vraća modelu i odgovor završava', async () => {
  setMode('tools-calc');
  await start();
  try {
    const before = fake.chatBodies.length;
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    const sent = fake.chatBodies[before] as { tools?: { function: { name: string } }[]; messages: { role: string; content: string }[] };
    assert.deepEqual(sent.tools?.map((t) => t.function.name), defaultTools.map((t) => t.name));
    assert.equal(sent.messages[0].role, 'system');
    assert.equal(sent.messages[0].content, TOOL_NOTE);

    const call = events.find((e) => e.event === 'tool_call')!;
    assert.equal(call.data.name, 'calc');
    assert.deepEqual(call.data.arguments, { expression: '17 * 23' });
    const result = events.find((e) => e.event === 'tool_result')!;
    assert.equal(result.data.ok, true);
    assert.deepEqual(result.data.result, { value: 391 });
    assert.equal(typeof result.data.duration_ms, 'number');
    const text = events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
    assert.equal(text, 'Rezultat je 391.');
    assert.equal(events.at(-1)?.event, 'done');
    // Logovi: samo ime alata i status, bez argumenata i rezultata.
    assert.ok(logs.some((l) => l.startsWith('TOOL calc ok')));
    assert.ok(!logs.join('\n').includes('17 * 23'));
  } finally {
    await stop();
  }
});

test('tools: model bez podrške za alate dobija 400 tools_unsupported', async () => {
  setMode('ok');
  await start();
  try {
    const res = await chat('beta:2b', { tools: true });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'tools_unsupported');
  } finally {
    await stop();
  }
});

test('tools: nepoznat alat vraća uredan rezultat greške modelu (zahtjev se ne ruši)', async () => {
  setMode('tools-unknown');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    const result = events.find((e) => e.event === 'tool_result')!;
    assert.equal(result.data.ok, false);
    assert.equal(result.data.error, 'unknown_tool');
    assert.equal(events.at(-1)?.event, 'done');
  } finally {
    await stop();
    setMode('ok');
  }
});

test('tools: korak limit (20): beskonačna petlja staje sa tool_limit', async () => {
  setMode('tools-loop');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    assert.equal(events.filter((e) => e.event === 'tool_call').length, 20);
    assert.equal(events.at(-1)?.event, 'error');
    assert.equal(events.at(-1)?.data.code, 'tool_limit');
  } finally {
    await stop();
    setMode('ok');
  }
});

// Alat koji traži potvrdu (mehanizam mora postojati i biti testiran).
const dangerTool: Tool = {
  name: 'danger',
  description: 'Test alat koji traži potvrdu.',
  parameters: { type: 'object', properties: { note: { type: 'string' } }, required: [] },
  readOnly: false,
  requiresConfirmation: true,
  run: () => ({ ok: true, result: { done: true } }),
};

test('potvrda: confirm_required se šalje, odobravanje izvršava alat', async () => {
  setMode('tools-confirm');
  await start([dangerTool]);
  try {
    const reader = (await chat('alfa:1b', { tools: true })).body!.getReader();
    const dec = new TextDecoder();
    let text = '';
    let id = '';
    while (!id) {
      const { value, done } = await reader.read();
      if (done) break;
      text += dec.decode(value);
      const m = /event: confirm_required\ndata: (\{.*\})/.exec(text);
      if (m) id = (JSON.parse(m[1]) as { id: string }).id;
    }
    assert.ok(id, 'confirm_required mora stići');
    const ok = await fetch(base + '/tool/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ id, approve: true }),
    });
    assert.equal(ok.status, 200);
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += dec.decode(value);
    }
    const events = parseEvents(text + rest);
    const result = events.find((e) => e.event === 'tool_result')!;
    assert.equal(result.data.ok, true);
    assert.equal(events.at(-1)?.event, 'done');
  } finally {
    await stop();
    setMode('ok');
  }
});

test('potvrda: odbijanje daje grešku "rejected", a nepoznat id 404', async () => {
  setMode('tools-confirm');
  await start([dangerTool]);
  try {
    const reader = (await chat('alfa:1b', { tools: true })).body!.getReader();
    const dec = new TextDecoder();
    let text = '';
    let id = '';
    while (!id) {
      const { value, done } = await reader.read();
      if (done) break;
      text += dec.decode(value);
      const m = /event: confirm_required\ndata: (\{.*\})/.exec(text);
      if (m) id = (JSON.parse(m[1]) as { id: string }).id;
    }
    const unknown = await fetch(base + '/tool/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ id: 'nepostojeci', approve: true }),
    });
    assert.equal(unknown.status, 404);
    await fetch(base + '/tool/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
      body: JSON.stringify({ id, approve: false }),
    });
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += dec.decode(value);
    }
    const events = parseEvents(text + rest);
    const result = events.find((e) => e.event === 'tool_result')!;
    assert.equal(result.data.ok, false);
    assert.equal(result.data.error, 'rejected');
  } finally {
    await stop();
    setMode('ok');
  }
});

test('potvrda rute traži token', async () => {
  await start();
  try {
    const res = await fetch(base + '/tool/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'x', approve: true }),
    });
    assert.equal(res.status, 401);
  } finally {
    await stop();
  }
});

test('duplikati: isti poziv se ne izvršava ponovo, petlja staje na limitu', async () => {
  setMode('tools-dup');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    const results = events.filter((e) => e.event === 'tool_result');
    const executed = results.filter((e) => e.data.ok === true);
    assert.equal(executed.length, 1, 'alat se izvršava samo jednom');
    const errors = results.filter((e) => e.data.ok === false).map((e) => String(e.data.error));
    assert.ok(errors.some((e) => e.startsWith('duplicate_call')));
    assert.ok(errors.some((e) => e.startsWith('duplicate_stop')));
    assert.equal(events.at(-1)?.data.code, 'tool_limit');
  } finally {
    await stop();
    setMode('ok');
  }
});

test('tekstualni poziv: JSON u ```json bloku se izvršava, a JSON se ne prikazuje u odgovoru', async () => {
  setMode('tools-text');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    const call = events.find((e) => e.event === 'tool_call');
    assert.equal(call?.data.name, 'calc');
    const result = events.find((e) => e.event === 'tool_result');
    assert.equal(result?.data.ok, true);
    const shown = events.filter((e) => e.event === 'token').map((e) => String(e.data.text)).join('');
    assert.equal(shown, 'Rezultat je 391.');
    assert.ok(!shown.includes('"name"'));
  } finally {
    await stop();
    setMode('ok');
  }
});

test('tekstualni poziv za NEREGISTROVAN alat se ne izvršava (tekst ostaje kakav jest)', async () => {
  setMode('tools-text-unknown');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true })).text());
    assert.ok(!events.some((e) => e.event === 'tool_call'));
    const shown = events.filter((e) => e.event === 'token').map((e) => String(e.data.text)).join('');
    assert.equal(shown, '{"name":"rm","arguments":{"path":"/"}}');
  } finally {
    await stop();
    setMode('ok');
  }
});

function sentToolNames(body: unknown): string[] | undefined {
  const tools = (body as { tools?: { function: { name: string } }[] }).tools;
  return tools?.map((t) => t.function.name);
}

test('enabledTools: modelu se šalju samo alati iz liste', async () => {
  setMode('tools-calc');
  await start();
  try {
    const before = fake.chatBodies.length;
    await (await chat('alfa:1b', { tools: true, enabledTools: ['calc'] })).text();
    assert.deepEqual(sentToolNames(fake.chatBodies[before]), ['calc']);
  } finally {
    await stop();
    setMode('ok');
  }
});

test('enabledTools: nepoznato ime se ignoriše i loguje samo broj odbačenih', async () => {
  setMode('tools-calc');
  await start();
  try {
    const before = fake.chatBodies.length;
    await (await chat('alfa:1b', { tools: true, enabledTools: ['calc', 'evil_tool'] })).text();
    assert.deepEqual(sentToolNames(fake.chatBodies[before]), ['calc']);
    assert.ok(logs.some((l) => l === 'TOOLS ignored 1'));
    assert.ok(!logs.join('\n').includes('evil_tool'));
  } finally {
    await stop();
    setMode('ok');
  }
});

test('enabledTools: isključen glavni prekidač (tools:false) ne šalje alate ni uz listu', async () => {
  setMode('tools-calc');
  await start();
  try {
    const before = fake.chatBodies.length;
    await (await chat('alfa:1b', { tools: false, enabledTools: ['calc'] })).text();
    assert.equal(sentToolNames(fake.chatBodies[before]), undefined);
  } finally {
    await stop();
    setMode('ok');
  }
});

test('enabledTools: prazna lista znači da se nijedan alat ne šalje', async () => {
  setMode('tools-calc');
  await start();
  try {
    const before = fake.chatBodies.length;
    const events = parseEvents(await (await chat('alfa:1b', { tools: true, enabledTools: [] })).text());
    assert.equal(sentToolNames(fake.chatBodies[before]), undefined);
    assert.ok(!events.some((e) => e.event === 'tool_call'));
  } finally {
    await stop();
    setMode('ok');
  }
});

test('enabledTools: parser ne izvršava alat koji nije u listi (ni iz teksta)', async () => {
  setMode('tools-text-now');
  await start();
  try {
    const events = parseEvents(await (await chat('alfa:1b', { tools: true, enabledTools: ['calc'] })).text());
    assert.ok(!events.some((e) => e.event === 'tool_call'), 'now nije u listi, ne smije se izvršiti');
    const shown = events.filter((e) => e.event === 'token').map((e) => String(e.data.text)).join('');
    assert.equal(shown, '{"name":"now","arguments":{}}');
  } finally {
    await stop();
    setMode('ok');
  }
});

test('enabledTools: loš oblik liste se odbija (400 invalid_request)', async () => {
  await start();
  try {
    const bad = await chat('alfa:1b', { tools: true, enabledTools: ['Računanje!'] });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).field, 'enabledTools');
    const notArray = await chat('alfa:1b', { tools: true, enabledTools: 'calc' });
    assert.equal(notArray.status, 400);
  } finally {
    await stop();
  }
});
