// Gmail OAuth (bez mreže): lažni Google endpointi, baza u memoriji. Provjerava se: state, šifrovanje tokena,
// opoziv, status bez tajni i logovi bez koda, state-a i tokena.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AccountStore } from '../auth/store.js';
import { decryptSecret } from '../security/secret-box.js';
import { GMAIL_SCOPES, GOOGLE_REVOKE_URL, GOOGLE_TOKEN_URL, emailFromIdToken } from './oauth.js';
import { OAuthStates, STATE_TTL_MS } from './states.js';
import { GmailStore, TICKET_TTL_MS } from './store.js';
import { callbackFlow, disconnectFlow, startFlow, statusFlow, type GmailDeps } from './service.js';

const ORIGINAL_KEY = process.env.CREDENTIALS_MASTER_KEY;
const KEY = randomBytes(32).toString('base64');
const REFRESH = 'REFRESH-TOKEN-TAJNO-998';
const CODE = 'AUTH-CODE-TAJNO-123';
const EMAIL = 'nalog@example.test';

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.CREDENTIALS_MASTER_KEY;
  else process.env.CREDENTIALS_MASTER_KEY = ORIGINAL_KEY;
});

function idToken(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email })).toString('base64url');
  return `h.${payload}.sig`;
}

interface Harness {
  deps: GmailDeps;
  accounts: AccountStore;
  userId: number;
  logs: string[];
  calls: { url: string; body: string }[];
  setNow(v: number): void;
}

function harness(tokenReply: () => Response = () => Response.json({ refresh_token: REFRESH, id_token: idToken(EMAIL) })): Harness {
  process.env.CREDENTIALS_MASTER_KEY = KEY;
  const accounts = new AccountStore(':memory:');
  const userId = accounts.createUser('owner@example.test', 'hash-not-used', true);
  const logs: string[] = [];
  const calls: { url: string; body: string }[] = [];
  let now = 1_000_000;
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body ?? '') });
    if (url === GOOGLE_TOKEN_URL) return tokenReply();
    if (url === GOOGLE_REVOKE_URL) return new Response('', { status: 200 });
    return new Response('', { status: 404 });
  };
  const h: Harness = {
    accounts,
    userId,
    logs,
    calls,
    setNow: (v) => {
      now = v;
    },
    deps: {
      store: new GmailStore(accounts.database()),
      states: new OAuthStates(),
      config: { clientId: 'web-client-id.apps.googleusercontent.com', clientSecret: 'CLIENT-SECRET-TEST', redirectUri: 'http://localhost:8787/oauth/google/callback' },
      fetch: fetchImpl,
      now: () => now,
      log: (line) => logs.push(line),
    },
  };
  return h;
}

// Pokretanje do state-a: ticket -> startFlow -> state iz URL-a.
function startAndGetState(h: Harness): string {
  const ticket = h.deps.store.createTicket(h.userId, h.deps.now());
  const r = startFlow(h.deps, ticket);
  assert.equal(r.ok, true);
  if (!r.ok) throw new Error('start');
  return new URL(r.location).searchParams.get('state') as string;
}

test('pokretanje: nevažeći ticket se odbija', () => {
  const h = harness();
  const r = startFlow(h.deps, 'ne-postoji');
  assert.deepEqual(r, { ok: false, status: 400, code: 'ticket_invalid' });
});

test('pokretanje: URL traži samo Gmail modify i send, offline, consent i tačan redirect', () => {
  const h = harness();
  const ticket = h.deps.store.createTicket(h.userId, h.deps.now());
  const r = startFlow(h.deps, ticket);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const u = new URL(r.location);
  assert.equal(u.searchParams.get('scope'), GMAIL_SCOPES.join(' '));
  assert.ok(u.searchParams.get('scope')?.includes('gmail.modify'));
  assert.ok(u.searchParams.get('scope')?.includes('gmail.send'));
  assert.ok(!u.searchParams.get('scope')?.includes('gmail.readonly'));
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('redirect_uri'), 'http://localhost:8787/oauth/google/callback');
});

test('ticket je jednokratan i istekao ticket se odbija', () => {
  const h = harness();
  const t1 = h.deps.store.createTicket(h.userId, h.deps.now());
  assert.equal(startFlow(h.deps, t1).ok, true);
  assert.equal(startFlow(h.deps, t1).ok, false, 'drugi put isti ticket ne prolazi');
  const t2 = h.deps.store.createTicket(h.userId, h.deps.now());
  h.setNow(h.deps.now() + TICKET_TTL_MS + 1);
  assert.equal(startFlow(h.deps, t2).ok, false, 'istekao ticket ne prolazi');
});

test('bez ključa ili klijenta: pokretanje vraća gmail_not_configured', () => {
  const h = harness();
  const ticket = h.deps.store.createTicket(h.userId, h.deps.now());
  delete process.env.CREDENTIALS_MASTER_KEY;
  assert.deepEqual(startFlow(h.deps, ticket), { ok: false, status: 503, code: 'gmail_not_configured' });
});

test('povratak: nepostojeći state se odbija i ne poziva se Google', async () => {
  const h = harness();
  const page = await callbackFlow(h.deps, { code: CODE, state: 'lazan-state' });
  assert.equal(page.status, 400);
  assert.equal(h.calls.length, 0);
});

test('povratak: istekao state se odbija', async () => {
  const h = harness();
  const state = startAndGetState(h);
  h.setNow(h.deps.now() + STATE_TTL_MS + 1);
  const page = await callbackFlow(h.deps, { code: CODE, state });
  assert.equal(page.status, 400);
  assert.equal(h.calls.length, 0);
});

test('state je jednokratan', async () => {
  const h = harness();
  const state = startAndGetState(h);
  assert.equal((await callbackFlow(h.deps, { code: CODE, state })).status, 200);
  assert.equal((await callbackFlow(h.deps, { code: CODE, state })).status, 400);
});

test('razmjena koda čuva šifrovan token, ne plaintext', async () => {
  const h = harness();
  const state = startAndGetState(h);
  const page = await callbackFlow(h.deps, { code: CODE, state });
  assert.equal(page.status, 200);
  const cipher = h.deps.store.tokenCipher(h.userId) as string;
  assert.ok(cipher, 'šifrat mora postojati');
  assert.ok(!cipher.includes(REFRESH), 'šifrat ne smije sadržati token');
  assert.equal(decryptSecret(cipher), REFRESH);
  assert.equal(h.deps.store.connection(h.userId)?.email, EMAIL);
});

test('greška razmjene: 502, nema veze, token se ne čuva', async () => {
  const h = harness(() => new Response('{"error":"invalid_grant"}', { status: 400 }));
  const state = startAndGetState(h);
  const page = await callbackFlow(h.deps, { code: CODE, state });
  assert.equal(page.status, 502);
  assert.equal(h.deps.store.tokenCipher(h.userId), null);
});

test('status vraća samo povezanost i email, bez tajni', async () => {
  const h = harness();
  const state = startAndGetState(h);
  await callbackFlow(h.deps, { code: CODE, state });
  const s = statusFlow(h.deps, h.userId);
  assert.equal(s.connected, true);
  assert.equal(s.email, EMAIL);
  const text = JSON.stringify(s);
  assert.ok(!text.includes(REFRESH) && !text.includes(CODE) && !text.includes('CLIENT-SECRET'));
  assert.deepEqual(statusFlow(h.deps, h.userId + 999), { connected: false });
});

test('opoziv: poziva revoke sa tokenom, briše šifrat i status postaje nepovezan', async () => {
  const h = harness();
  const state = startAndGetState(h);
  await callbackFlow(h.deps, { code: CODE, state });
  const out = await disconnectFlow(h.deps, h.userId);
  assert.deepEqual(out, { connected: false, revoked: true });
  const revoke = h.calls.find((c) => c.url === GOOGLE_REVOKE_URL);
  assert.ok(revoke?.body.includes(REFRESH), 'revoke mora dobiti token');
  assert.equal(h.deps.store.tokenCipher(h.userId), null);
  assert.equal(statusFlow(h.deps, h.userId).connected, false);
});

test('opoziv bez veze: lokalno se briše i prijavljuje revoked=false', async () => {
  const h = harness();
  const state = startAndGetState(h);
  await callbackFlow(h.deps, { code: CODE, state });
  h.deps.fetch = async () => {
    throw new Error('network');
  };
  assert.deepEqual(await disconnectFlow(h.deps, h.userId), { connected: false, revoked: false });
  assert.equal(h.deps.store.tokenCipher(h.userId), null);
});

test('logovi ne sadrže kod, state, token ni tajnu klijenta', async () => {
  const h = harness();
  const state = startAndGetState(h);
  await callbackFlow(h.deps, { code: CODE, state });
  await disconnectFlow(h.deps, h.userId);
  const all = h.logs.join('\n');
  for (const secret of [CODE, state, REFRESH, 'CLIENT-SECRET-TEST']) {
    assert.ok(!all.includes(secret), 'u logu ne smije biti tajna');
  }
  assert.ok(h.logs.length > 0, 'log radi (metapodaci)');
});

test('email iz id_tokena: samo payload; neispravan token daje null', () => {
  assert.equal(emailFromIdToken(idToken(EMAIL)), EMAIL);
  assert.equal(emailFromIdToken('nije-token'), null);
});
