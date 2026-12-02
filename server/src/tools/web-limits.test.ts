import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebBudget, TtlCache, neutralizeText, capSnippets, toWebErrorCode, WEB_ERROR_CODES } from './web-limits.js';
import { createWebSearchTool } from './web-search.js';
import type { NetDeps } from './web-fetch.js';
import type { SearchHit, SearchProvider } from './search.js';
import { WebError } from '../net/guard.js';
import { RateLimiter } from '../rate-limit.js';

const SECRET_QUERY = 'tajni-upit-77';

function hit(snippet: string): SearchHit {
  return { title: 'Naslov', url: 'https://r.example/x', domain: 'r.example', snippet };
}

const okNet: NetDeps = {
  async resolve() {
    return ['93.184.216.34'];
  },
  async send() {
    throw new Error('ne bi se smjelo pozvati');
  },
};

function fakeProvider(hits: SearchHit[] | (() => Promise<SearchHit[]>)) {
  const calls: string[] = [];
  const provider: SearchProvider = {
    name: 'fake',
    async search(query) {
      calls.push(query);
      return typeof hits === 'function' ? hits() : hits;
    },
  };
  return { provider, calls };
}

// ---- WebBudget ----

test('budžet pretraga: najviše onoliko koliko je dozvoljeno po odgovoru', () => {
  const b = new WebBudget(2, 2, 20_000);
  assert.equal(b.takeSearch(), true);
  assert.equal(b.takeSearch(), true);
  assert.equal(b.takeSearch(), false);
  // Čitanja stranica imaju svoj brojač.
  assert.equal(b.takeFetch(), true);
  assert.equal(b.takeFetch(), true);
  assert.equal(b.takeFetch(), false);
});

test('budžet vremena: broji samo web pozive i ne ide ispod nule', () => {
  const b = new WebBudget(2, 2, 20_000);
  assert.equal(b.timeLeftMs(), 20_000);
  b.spend(15_000);
  assert.equal(b.timeLeftMs(), 5_000);
  b.spend(10_000);
  assert.equal(b.timeLeftMs(), 0);
});

test('vrijeme modela ne troši budžet: bez web poziva ostaje puno vrijeme', () => {
  // Model može da radi i minut prije prvog poziva alata; to se ne smije računati u web budžet.
  const b = new WebBudget(2, 2, 20_000);
  assert.equal(b.timeLeftMs(), 20_000);
});

// ---- TtlCache ----

test('keš vraća unos do isteka roka, zatim ga izbacuje', () => {
  let t = 0;
  const c = new TtlCache<string>(1_000, 10, () => t);
  c.set('a', 'vrijednost');
  assert.equal(c.get('a'), 'vrijednost');
  t = 999;
  assert.equal(c.get('a'), 'vrijednost');
  t = 1_000;
  assert.equal(c.get('a'), undefined);
  assert.equal(c.size(), 0);
});

test('keš kad je pun izbacuje najstariji unos', () => {
  const c = new TtlCache<number>(60_000, 2, () => 0);
  c.set('a', 1);
  c.set('b', 2);
  c.set('c', 3);
  assert.equal(c.size(), 2);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2);
  assert.equal(c.get('c'), 3);
});

// ---- neutralizeText / capSnippets ----

test('neutralizeText uklanja kontrolne znakove i neutralizuje granice ===', () => {
  const out = neutralizeText('a\u0000b\u0007c\u007f====d');
  assert.equal(out, 'abc= = =d');
  assert.ok(!out.includes('==='));
});

test('neutralizeText ostavlja običan tekst i novi red', () => {
  assert.equal(neutralizeText('Riječ\nsljedeća'), 'Riječ\nsljedeća');
});

test('capSnippets skraćuje izvode tako da ukupno ne prijeđe budžet', () => {
  const hits = [hit('a'.repeat(10)), hit('b'.repeat(10)), hit('c'.repeat(10))];
  const capped = capSnippets(hits, 15);
  assert.deepEqual(
    capped.map((h) => h.snippet.length),
    [10, 5, 0]
  );
  assert.equal(capped.reduce((n, h) => n + h.snippet.length, 0), 15);
});

// ---- toWebErrorCode ----

test('toWebErrorCode mapira interne kodove na registar', () => {
  assert.equal(toWebErrorCode('search_unavailable'), 'web_provider_failed');
  assert.equal(toWebErrorCode('timeout'), 'web_timeout');
  assert.equal(toWebErrorCode('aborted'), 'web_timeout');
  assert.equal(toWebErrorCode('blocked_address'), 'web_blocked');
  assert.equal(toWebErrorCode('blocked_port'), 'web_blocked');
  assert.equal(toWebErrorCode('nešto_novo'), 'web_failed');
});

test('svaki kod koji se vraća modelu je u registru', () => {
  for (const code of ['search_unavailable', 'timeout', 'aborted', 'blocked_address', 'x']) {
    assert.ok((WEB_ERROR_CODES as readonly string[]).includes(toWebErrorCode(code)));
  }
});

// ---- web_search: putanje grešaka i keša ----

test('budžet pretraga: druga pretraga u istom odgovoru vraća web_budget_exceeded bez poziva pretraživaču', async () => {
  const { provider, calls } = fakeProvider([hit('izvod')]);
  const logs: string[] = [];
  const tool = createWebSearchTool({
    net: okNet,
    provider,
    log: (l) => logs.push(l),
    budget: new WebBudget(1, 1, 20_000),
    now: () => new Date('2026-12-02T10:00:00+01:00'),
  });
  assert.equal((await tool.run({ query: 'prva' })).ok, true);
  assert.deepEqual(await tool.run({ query: 'druga' }), { ok: false, error: 'web_budget_exceeded' });
  assert.equal(calls.length, 1);
});

test('istekao budžet vremena: web_timeout bez poziva pretraživaču', async () => {
  const { provider, calls } = fakeProvider([hit('izvod')]);
  const budget = new WebBudget(2, 2, 1_000);
  const tool = createWebSearchTool({
    net: okNet,
    provider,
    log: () => {},
    budget,
  });
  // Web pozivi su potrošili cijeli budžet vremena.
  budget.spend(5_000);
  assert.deepEqual(await tool.run({ query: 'kasno' }), { ok: false, error: 'web_timeout' });
  assert.equal(calls.length, 0);
});

test('rate limit po korisniku: web_rate_limited kad se prekorači', async () => {
  const { provider, calls } = fakeProvider([hit('izvod')]);
  const tool = createWebSearchTool({
    net: okNet,
    provider,
    log: () => {},
    limiter: new RateLimiter(1),
    userId: 7,
  });
  assert.equal((await tool.run({ query: 'prva' })).ok, true);
  assert.deepEqual(await tool.run({ query: 'druga' }), { ok: false, error: 'web_rate_limited' });
  assert.equal(calls.length, 1);
});

test('prazan rezultat pretrage: web_no_results, ne prazan uspjeh', async () => {
  const { provider } = fakeProvider([]);
  const tool = createWebSearchTool({ net: okNet, provider, log: () => {} });
  assert.deepEqual(await tool.run({ query: 'ništa' }), { ok: false, error: 'web_no_results' });
});

test('pad pretraživača (captcha/nedostupan): web_provider_failed, ne prazan rezultat', async () => {
  const { provider } = fakeProvider(async () => {
    throw new WebError('search_unavailable');
  });
  const logs: string[] = [];
  const tool = createWebSearchTool({ net: okNet, provider, log: (l) => logs.push(l) });
  assert.deepEqual(await tool.run({ query: SECRET_QUERY }), { ok: false, error: 'web_provider_failed' });
  assert.ok(logs.every((l) => !l.includes(SECRET_QUERY)));
});

test('keš: ponovljena ista pretraga ne ide ponovo pretraživaču', async () => {
  const { provider, calls } = fakeProvider([hit('izvod')]);
  const tool = createWebSearchTool({
    net: okNet,
    provider,
    log: () => {},
    cache: new TtlCache(60_000, 10, () => 0),
    now: () => new Date('2026-12-02T10:00:00+01:00'),
  });
  const first = await tool.run({ query: 'isto' });
  const second = await tool.run({ query: 'isto' });
  assert.equal(calls.length, 1);
  assert.deepEqual(second, first);
});

test('neutralizacija: naslov i izvod iz pretrage ne sadrže granice ===', async () => {
  const { provider } = fakeProvider([{ title: 'T===X', url: 'https://r.example/x', domain: 'r.example', snippet: 'a===b' }]);
  const tool = createWebSearchTool({ net: okNet, provider, log: () => {} });
  const res = await tool.run({ query: 'x' });
  const serialized = JSON.stringify(res);
  assert.ok(!serialized.includes('==='));
});
