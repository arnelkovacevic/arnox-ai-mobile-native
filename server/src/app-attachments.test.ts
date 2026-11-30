// Prilozi preko HTTP-a: upload, greške, brisanje, alat search_attachment i uputa modelu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';
import { AttachmentStore } from './attachments/store.js';
import { createSearchAttachmentTool } from './attachments/search-tool.js';
import { ATTACHMENT_NOTE } from './attachments/note.js';
import { defaultTools } from './tools/registry.js';
import { startFakeOllama, type FakeOllama } from './test/fake-ollama.js';
import { testAuth } from './test/auth-helper.js';
const AUTH = testAuth();

const TOKEN = 'p'.repeat(48);
const FIX = join(import.meta.dirname, 'attachments', 'test-fixtures');
let fake: FakeOllama;
let server: Server;
let base: string;
let store: AttachmentStore;

before(async () => {
  fake = await startFakeOllama();
  fake.setMode('chat-ok');
  store = new AttachmentStore(':memory:');
  const app = createApp({ accounts: AUTH.store,
    config: { ...loadConfig({ SERVER_TOKEN: TOKEN }) },
    ollama: createOllamaClient(fake.url, 2000),
    log: () => {},
    heartbeatMs: 60_000,
    attachments: store,
    toolsFor: ({ attachmentIds }) => [...defaultTools, createSearchAttachmentTool(store, attachmentIds, () => {})],
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fake.close();
  store.close();
});

async function upload(bytes: Buffer, name: string, type: string, token = AUTH.token): Promise<{ status: number; body: Record<string, unknown> }> {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(base + '/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

test('PDF sa tekstom: 200, broj stranica i dijelova', async () => {
  const r = await upload(readFileSync(join(FIX, 'doc10.pdf')), 'doc10.pdf', 'application/pdf');
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, 'pdf');
  assert.equal(r.body.pages, 10);
  assert.ok((r.body.chunks as number) >= 10);
  assert.equal(r.body.name, 'doc10.pdf');
});

test('skenirani PDF: 422 no_text (ne tvrdi da je obrađen)', async () => {
  const r = await upload(readFileSync(join(FIX, 'scan.pdf')), 'scan.pdf', 'application/pdf');
  assert.equal(r.status, 422);
  assert.equal(r.body.error, 'no_text');
});

test('CSV sa zaglavljem: 200, broj redova', async () => {
  const csv = ['ime,grad,iznos', ...Array.from({ length: 500 }, (_, i) => `Osoba${i},Grad${i % 17},${i * 3}`)].join('\n');
  const r = await upload(Buffer.from(csv), 'data.csv', 'text/csv');
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, 'csv');
  assert.equal(r.body.rows, 500);
});

test('nepodržan tip: 415; bez tokena: 401; bez fajla: 400', async () => {
  assert.equal((await upload(Buffer.from('x'), 'a.docx', 'application/vnd.openxmlformats')).status, 415);
  assert.equal((await upload(Buffer.from('x'), 'a.csv', 'text/csv', 'nevazeci')).status, 401);
  const form = new FormData();
  form.append('drugo', 'x');
  const res = await fetch(base + '/upload', { method: 'POST', headers: { Authorization: `Bearer ${AUTH.token}` }, body: form });
  assert.equal(res.status, 400);
});

test('pretraga kroz alat i brisanje: prilog nestaje iz rezultata', async () => {
  const pdf = await upload(readFileSync(join(FIX, 'doc10.pdf')), 'doc10.pdf', 'application/pdf');
  const id = pdf.body.attachment_id as number;
  const hits = store.search([id], 'Bjelasnica', 5);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].locator, 'str. 3');
  const del = await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(del.status, 200);
  assert.equal(store.search([id], 'Bjelasnica', 5).length, 0);
  const again = await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(again.status, 404);
});

async function chat(body: Record<string, unknown>): Promise<string> {
  const res = await fetch(base + '/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AUTH.token}` },
    body: JSON.stringify({ model: 'alfa:1b', messages: [{ role: 'user', content: 'Šta piše na stranici 3?' }], tools: true, ...body }),
  });
  return res.text();
}

test('uputa o prilozima stiže modelu samo kad je alat uključen i razgovor ima priloge', async () => {
  const pdf = await upload(readFileSync(join(FIX, 'doc10.pdf')), 'doc10.pdf', 'application/pdf');
  const id = pdf.body.attachment_id as number;

  fake.chatBodies.length = 0;
  await chat({ enabledTools: ['search_attachment'], attachments: [id] });
  const on = fake.chatBodies[0] as { messages: { role: string; content: string }[] };
  assert.ok(on.messages.some((m) => m.role === 'system' && m.content === ATTACHMENT_NOTE));

  fake.chatBodies.length = 0;
  await chat({ enabledTools: ['calc'], attachments: [id] });
  const off = fake.chatBodies[0] as { messages: { role: string; content: string }[] };
  assert.equal(off.messages.some((m) => m.content === ATTACHMENT_NOTE), false);

  await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
});

test('loš oblik polja attachments: 400', async () => {
  const text = await chat({ enabledTools: ['search_attachment'], attachments: ['nije-broj'] });
  assert.match(text, /"error":"invalid_request"/);
});
