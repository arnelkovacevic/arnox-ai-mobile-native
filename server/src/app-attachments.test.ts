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
import { createAttachmentReadTools } from './attachments/read-tools.js';
import { buildXlsx } from './test/xlsx-builder.js';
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
    toolsFor: ({ attachmentIds, userId }) => [
      ...defaultTools,
      createSearchAttachmentTool(store, userId, attachmentIds, () => {}),
      ...createAttachmentReadTools(store, userId, () => {}),
    ],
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
  const hits = store.search(AUTH.userId, [id], 'Bjelasnica', 5);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].locator, 'str. 3');
  const del = await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
  assert.equal(del.status, 200);
  assert.equal(store.search(AUTH.userId, [id], 'Bjelasnica', 5).length, 0);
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
  // Uputa stiže uz listu priloga (id, ime, vrsta): model mora znati id-jeve za alate.
  const note = on.messages.find((m) => m.role === 'system' && m.content.startsWith(ATTACHMENT_NOTE));
  assert.ok(note);
  assert.match(note.content, new RegExp(`- id ${id}: doc10\\.pdf`));

  fake.chatBodies.length = 0;
  await chat({ enabledTools: ['calc'], attachments: [id] });
  const off = fake.chatBodies[0] as { messages: { role: string; content: string }[] };
  assert.equal(off.messages.some((m) => m.content.startsWith(ATTACHMENT_NOTE)), false);

  await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
});

test('XLSX sa dva lista: 200, sažetak listova i redova', async () => {
  const xlsx = buildXlsx([
    { name: 'Plan', rows: [['ime', 'grad', 'iznos'], ['Ana', 'Mostar', 12], ['Ivo', 'Tuzla', 7]] },
    { name: 'Budzet', rows: [['stavka', 'iznos'], ['hrana', 250]] },
  ]);
  const r = await upload(xlsx, 'plan.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(r.status, 200);
  assert.equal(r.body.kind, 'xlsx');
  assert.equal(r.body.sheets, 2);
  assert.equal(r.body.rows, 5);
  await fetch(`${base}/attachments/${r.body.attachment_id as number}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
});

test('XLSX preko 10 listova: 413 (ne skraćuje se tiho)', async () => {
  const sheets = Array.from({ length: 11 }, (_, i) => ({ name: `L${i}`, rows: [['a', 'b']] }));
  const r = await upload(buildXlsx(sheets), 'puno.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(r.status, 413);
  assert.equal(r.body.error, 'too_many_sheets');
});

test('XLSX preko 20000 redova: 413 (odbijen, ne skraćuje se)', async () => {
  const rows = Array.from({ length: 20001 }, (_, i) => [`red ${i}`]);
  const r = await upload(buildXlsx([{ name: 'Veliki', rows }]), 'veliki.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(r.status, 413);
  assert.equal(r.body.error, 'too_many_rows');
});

test('neispravan XLSX: 400 xlsx_invalid', async () => {
  const r = await upload(Buffer.from('nije tabela'), 'lose.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'xlsx_invalid');
});

test('prilog drugog korisnika: pretraga i brisanje ga ne vide', async () => {
  const pdf = await upload(readFileSync(join(FIX, 'doc10.pdf')), 'doc10.pdf', 'application/pdf');
  const id = pdf.body.attachment_id as number;
  assert.equal(store.search(AUTH.userId + 1000, [id], 'Bjelasnica', 5).length, 0);
  assert.equal(store.deleteOwned(AUTH.userId + 1000, id), false);
  await fetch(`${base}/attachments/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${AUTH.token}` } });
});

test('fajl preko 10 MB: 413 too_large (ne greška mreže), a server nastavlja da radi', async () => {
  const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x61);
  const r = await upload(big, 'veliki.csv', 'text/csv');
  assert.equal(r.status, 413);
  assert.equal(r.body.error, 'too_large');
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
});

test('neispravan XLSX ne ruši server: sljedeći zahtjev i dalje radi', async () => {
  const bad = await upload(Buffer.from('ovo nije xlsx'), 'pokvaren.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(bad.status, 400);
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
});

test('loš oblik polja attachments: 400', async () => {
  const text = await chat({ enabledTools: ['search_attachment'], attachments: ['nije-broj'] });
  assert.match(text, /"error":"invalid_request"/);
});
