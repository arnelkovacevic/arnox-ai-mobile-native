// Gmail alati i API (bez mreže): lažni Google, baza u memoriji. Provjerava se: validacija, dozvole,
// zaštita zaglavlja, skraćivanje tijela, greške i logovi bez sadržaja.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AccountStore } from '../auth/store.js';
import { AccessTokens } from './access.js';
import { GmailApi, buildRawMessage, parseRecipients } from './api.js';
import { GMAIL_SCOPES } from './oauth.js';
import { GmailStore } from './store.js';
import { GmailToolPermissions, GMAIL_TOOL_NAMES } from './permissions.js';
import { createGmailTools, MAIL_BODY_MAX_CHARS } from './tools.js';
import { encryptSecret } from '../security/secret-box.js';

const ORIGINAL_KEY = process.env.CREDENTIALS_MASTER_KEY;
const KEY = randomBytes(32).toString('base64');
const REFRESH = 'REFRESH-TAJNO-555';
const ACCESS = 'ACCESS-TAJNO-777';
const SECRET_SUBJECT = 'TAJNA-TEMA-PORUKE';
const SECRET_BODY = 'TAJNI-TEKST-TIJELA';

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.CREDENTIALS_MASTER_KEY;
  else process.env.CREDENTIALS_MASTER_KEY = ORIGINAL_KEY;
});

const MODES_ALL_ASK = Object.fromEntries(GMAIL_TOOL_NAMES.map((n) => [n, 'ask'])) as Record<(typeof GMAIL_TOOL_NAMES)[number], 'ask'>;

interface Ctx {
  accounts: AccountStore;
  userId: number;
  logs: string[];
  sent: { url: string; method: string; body: string }[];
  reply: (url: string, method: string) => Response | undefined;
}

function setup(reply?: Ctx['reply']): Ctx {
  process.env.CREDENTIALS_MASTER_KEY = KEY;
  const accounts = new AccountStore(':memory:');
  const userId = accounts.createUser('owner@example.test', 'hash-not-used', true);
  const store = new GmailStore(accounts.database());
  store.save(userId, 'owner@example.test', encryptSecret(REFRESH), 1);
  const logs: string[] = [];
  const sent: Ctx['sent'] = [];
  const ctx: Ctx = { accounts, userId, logs, sent, reply: reply ?? (() => undefined) };
  return ctx;
}

function apiFor(ctx: Ctx): { api: GmailApi; store: GmailStore } {
  const store = new GmailStore(ctx.accounts.database());
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    ctx.sent.push({ url, method, body: String(init?.body ?? '') });
    if (url.startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: ACCESS, expires_in: 3600 });
    const custom = ctx.reply(url, method);
    if (custom) return custom;
    return new Response('{}', { status: 404 });
  };
  const tokens = new AccessTokens(store, 'cid', 'csec', fetchImpl, () => 1_000);
  return { api: new GmailApi(tokens, fetchImpl), store };
}

function toolsFor(ctx: Ctx, modes = MODES_ALL_ASK as Record<(typeof GMAIL_TOOL_NAMES)[number], 'ask' | 'always' | 'blocked'>) {
  const { api } = apiFor(ctx);
  return createGmailTools({ api, userId: ctx.userId, log: (l) => ctx.logs.push(l), now: () => 1_000 }, modes);
}

function tool(list: ReturnType<typeof createGmailTools>, name: string) {
  const t = list.find((x) => x.name === name);
  assert.ok(t, `alat ${name} nije ponuđen`);
  return t;
}

test('dozvole: blocked sakriva alat, ask traži potvrdu, always ne traži', () => {
  const ctx = setup();
  const modes = { ...MODES_ALL_ASK, search_emails: 'blocked', send_email_message: 'always' } as never;
  const list = toolsFor(ctx, modes);
  assert.equal(list.find((x) => x.name === 'search_emails'), undefined, 'blocked ne smije biti ponuđen');
  assert.equal(tool(list, 'send_email_message').requiresConfirmation, false);
  assert.equal(tool(list, 'get_email_message').requiresConfirmation, true);
});

test('dozvole se čuvaju po alatu, zadano je ask', () => {
  const ctx = setup();
  const perms = new GmailToolPermissions(ctx.accounts.database());
  assert.equal(perms.all(ctx.userId).search_emails, 'ask');
  perms.set(ctx.userId, 'search_emails', 'always', 1);
  assert.equal(perms.all(ctx.userId).search_emails, 'always');
  assert.equal(perms.all(ctx.userId + 99).search_emails, 'ask', 'tuđe dozvole se ne vide');
});

test('validacija: loši ID-jevi i adrese se odbijaju bez poziva Google-u', async () => {
  const ctx = setup();
  const list = toolsFor(ctx);
  assert.equal((await tool(list, 'get_email_message').run({ message_id: '../../etc' })).ok, false);
  assert.equal((await tool(list, 'send_email_message').run({ to: 'nije-adresa', subject: 'x', body: 'y' })).ok, false);
  assert.equal((await tool(list, 'move_message_to_trash').run({ message_id: 'a/b' })).ok, false);
  assert.equal(ctx.sent.filter((s) => s.url.includes('gmail.googleapis.com')).length, 0);
});

test('zaglavlje: CR/LF u naslovu ne može da ubaci novo zaglavlje', () => {
  const raw = buildRawMessage({ to: ['ana@example.test'], subject: 'Naslov\r\nBcc: spy@example.test', body: 'tijelo' });
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const headers = decoded.split('\r\n\r\n')[0].split('\r\n');
  assert.equal(headers.filter((h) => h.startsWith('Bcc:')).length, 0, 'nema ubačenog Bcc zaglavlja');
  assert.ok(headers.some((h) => h.startsWith('Subject:')));
});

test('adrese: više primalaca zarezom, najviše 10, bez praznih', () => {
  assert.deepEqual(parseRecipients('a@x.ba, b@y.ba'), ['a@x.ba', 'b@y.ba']);
  assert.equal(parseRecipients(''), null);
  assert.equal(parseRecipients(Array.from({ length: 11 }, (_, i) => `u${i}@x.ba`).join(',')), null);
});

test('pretraga: vraća sažetke bez tijela i poštuje max 10', async () => {
  const ctx = setup((url, method) => {
    if (url.includes('/messages?q=')) {
      return Response.json({ messages: Array.from({ length: 12 }, (_, i) => ({ id: `m${i}ABC` })) });
    }
    if (url.includes('/messages/m') && url.includes('format=metadata')) {
      return Response.json({
        id: 'm0ABC',
        threadId: 't1',
        snippet: 'izvod',
        payload: { headers: [{ name: 'From', value: 'ana@example.test' }, { name: 'Subject', value: SECRET_SUBJECT }] },
      });
    }
    void method;
    return undefined;
  });
  const res = await tool(toolsFor(ctx), 'search_emails').run({ query: 'from:ana', max_results: 50 });
  assert.equal(res.ok, true);
  const msgs = (res.result as { messages: unknown[] }).messages;
  assert.equal(msgs.length, 10, 'najviše 10 poruka');
  assert.ok(!JSON.stringify(res).includes(SECRET_BODY));
});

test('čitanje poruke: tijelo se odsjeca na limit', async () => {
  const body = Buffer.from(SECRET_BODY + 'x'.repeat(5000)).toString('base64url');
  const ctx = setup((url) => {
    if (url.includes('format=full')) {
      return Response.json({ id: 'mABC', payload: { headers: [], mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: body } }] } });
    }
    return undefined;
  });
  const res = await tool(toolsFor(ctx), 'get_email_message').run({ message_id: 'mABC' });
  assert.equal(res.ok, true);
  const text = (res.result as { body: string }).body;
  assert.equal(text.length, MAIL_BODY_MAX_CHARS);
});

test('greška Google-a: 401 vraća gmail_auth_failed, 404 gmail_not_found', async () => {
  const ctx = setup((url) => (url.includes('/messages/mABC') ? new Response('', { status: 401 }) : undefined));
  const r1 = await tool(toolsFor(ctx), 'get_email_message').run({ message_id: 'mABC' });
  assert.deepEqual(r1, { ok: false, error: 'gmail_auth_failed' });
  const ctx2 = setup((url) => (url.includes('/messages/mABC') ? new Response('', { status: 404 }) : undefined));
  const r2 = await tool(toolsFor(ctx2), 'get_email_message').run({ message_id: 'mABC' });
  assert.deepEqual(r2, { ok: false, error: 'gmail_not_found' });
});

test('slanje: poziva messages.send sa sirovom porukom i vraća potvrdu', async () => {
  const ctx = setup((url, method) => (url.endsWith('/messages/send') && method === 'POST' ? Response.json({ id: 'sentABC', threadId: 'tABC' }) : undefined));
  const res = await tool(toolsFor(ctx), 'send_email_message').run({ to: 'ana@example.test', subject: 'Pozdrav', body: 'Ćao' });
  assert.deepEqual(res, { ok: true, result: { id: 'sentABC', thread_id: 'tABC', sent: true } });
  const call = ctx.sent.find((s) => s.url.endsWith('/messages/send'));
  assert.ok(call && call.body.includes('"raw"'));
});

test('logovi ne sadrže tajne, sadržaj, adrese ni ID-jeve poruka', async () => {
  const ctx = setup((url) => {
    if (url.includes('/messages?q=')) return Response.json({ messages: [{ id: 'mSECRET1' }] });
    if (url.includes('format=metadata')) return Response.json({ id: 'mSECRET1', payload: { headers: [{ name: 'Subject', value: SECRET_SUBJECT }] } });
    return undefined;
  });
  await tool(toolsFor(ctx), 'search_emails').run({ query: 'tajna pretraga' });
  const all = ctx.logs.join('\n');
  for (const s of [SECRET_SUBJECT, REFRESH, ACCESS, 'tajna pretraga', 'mSECRET1', 'ana@example.test']) {
    assert.ok(!all.includes(s), `u logu ne smije biti: ${s}`);
  }
  assert.ok(ctx.logs.some((l) => l.startsWith('GMAIL search_emails')), 'log sadrži samo naziv i ishod');
});

test('odgovor: šalje u istoj niti sa In-Reply-To i References, naslov dobija Re:', async () => {
  const ctx = setup((url, method) => {
    if (url.includes('format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID')) {
      return Response.json({
        id: 'mABC',
        threadId: 'tTHREAD1',
        payload: { headers: [{ name: 'From', value: 'Ana <ana@example.test>' }, { name: 'Subject', value: 'Sastanak' }, { name: 'Message-ID', value: '<orig-1@mail.example.test>' }] },
      });
    }
    if (url.endsWith('/messages/send') && method === 'POST') return Response.json({ id: 'sentR', threadId: 'tTHREAD1' });
    return undefined;
  });
  const res = await tool(toolsFor(ctx), 'reply_to_email').run({ message_id: 'mABC', body: 'Vidimo se u 10' });
  assert.equal(res.ok, true);
  const call = ctx.sent.find((s) => s.url.endsWith('/messages/send'));
  assert.ok(call && call.body.includes('"threadId":"tTHREAD1"'), 'odgovor mora ići u istu nit');
  const raw = JSON.parse(call!.body).raw as string;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  assert.ok(decoded.includes('To: ana@example.test'));
  assert.ok(decoded.includes('In-Reply-To: <orig-1@mail.example.test>'));
  assert.ok(decoded.includes('References: <orig-1@mail.example.test>'));
  assert.ok(decoded.includes('Subject: Re: Sastanak'));
});

test('obim: nijedan alat nije izvan skupa sa slika 31–32, i scope compose je tu', () => {
  assert.equal(GMAIL_TOOL_NAMES.length, 25);
  assert.ok(GMAIL_SCOPES.includes('https://www.googleapis.com/auth/gmail.compose'));
  assert.ok(!GMAIL_SCOPES.some((s) => s.includes('mail.google.com')), 'trajno brisanje nije uključeno');
});
