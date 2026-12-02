import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWebSearchTool, queryWithToday } from './web-search.js';
import type { NetDeps, RawResponse } from './web-fetch.js';
import type { SearchProvider } from './search.js';

const SECRET_QUERY = 'tajni-upit-42';
const SECRET_URL = 'https://ok.example/stranica-42';

function net(reply: RawResponse): NetDeps {
  return {
    async resolve() {
      return ['93.184.216.34'];
    },
    async send() {
      return reply;
    },
  };
}

const provider: SearchProvider = {
  name: 'fake',
  async search(query) {
    // Upit dobija današnji datum na kraju (server ga dodaje sam).
    assert.ok(query.startsWith(SECRET_QUERY));
    assert.match(query, /\d{4}-\d{2}-\d{2} [A-Za-z]+ \d{4}$/);
    return [{ title: 'Rezultat', url: 'https://r.example/x', domain: 'r.example', snippet: 'izvod' }];
  },
};

test('upit i url istovremeno, ili nijedno: greška bez poziva', async () => {
  const logs: string[] = [];
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider, log: (l) => logs.push(l) });
  assert.equal((await tool.run({})).ok, false);
  assert.equal((await tool.run({ query: 'a', url: 'https://x.example/' })).ok, false);
});

test('pretraga vraća rezultate i izvore; log ne sadrži upit', async () => {
  const logs: string[] = [];
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider, log: (l) => logs.push(l) });
  const res = await tool.run({ query: SECRET_QUERY });
  assert.equal(res.ok, true);
  assert.equal(res.sources?.length, 1);
  assert.ok(logs.every((l) => !l.includes(SECRET_QUERY)));
});

test('čitanje stranice vraća tekst (skraćen na 8000 znakova) i izvor', async () => {
  const body = `<title>Stranica</title><p>${'x'.repeat(9000)}</p>`;
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: Buffer.from(body) }), provider, log: () => {} });
  const res = await tool.run({ url: SECRET_URL });
  assert.equal(res.ok, true);
  const r = res.result as { text: string; truncated: boolean; title: string };
  assert.equal(r.text.length, 8000);
  assert.equal(r.truncated, true);
  assert.equal(r.title, 'Stranica');
  assert.equal(res.sources?.[0].domain, 'ok.example');
});

test('greške alata vraćaju kod, ne poruku sa adresom', async () => {
  const logs: string[] = [];
  const blocked: NetDeps = {
    async resolve() {
      return ['10.0.0.5'];
    },
    async send() {
      throw new Error('ne bi se smjelo pozvati');
    },
  };
  const tool = createWebSearchTool({ net: blocked, provider, log: (l) => logs.push(l) });
  const res = await tool.run({ url: 'https://interni.example/' });
  assert.deepEqual(res, { ok: false, error: 'web_blocked' });
  assert.ok(logs.every((l) => !l.includes('interni.example')));
});

test('alat traži potvrdu i nikad ne šalje zahtjev bez nje (potvrda je u appu)', () => {
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider, log: () => {} });
  assert.equal(tool.requiresConfirmation, true);
  assert.equal(tool.readOnly, true);
});

// Današnji datum (zona Europe/Rome) ide u upit za pretragu, automatski.
test('queryWithToday dodaje današnji datum na kraj upita, bez duplikata', () => {
  const now = new Date('2026-12-02T10:00:00+01:00');
  assert.equal(queryWithToday('Liga prvaka sljedeća utakmica', now), 'Liga prvaka sljedeća utakmica 2026-12-02 December 2026');
  assert.equal(queryWithToday('utakmica 2026-12-02', now), 'utakmica 2026-12-02');
  // Godina već u pitanju: datum se ne dodaje.
  assert.equal(queryWithToday('utakmica 2025', now), 'utakmica 2025');
});

// Datum ide u sve upite (ne samo vremenski osjetljive), namjerno: traženo je da model uvijek dobije današnji datum.
test('datum se dodaje i upitima koji nisu vremenski osjetljivi', async () => {
  const seen: string[] = [];
  const recording: SearchProvider = {
    name: 'rec',
    async search(query) {
      seen.push(query);
      return [{ title: 'R', url: 'https://r.example/x', domain: 'r.example', snippet: 'izvod' }];
    },
  };
  const tool = createWebSearchTool({
    net: net({ status: 200, contentType: 'text/html', body: null }),
    provider: recording,
    log: () => {},
    now: () => new Date('2026-12-02T10:00:00+01:00'),
  });
  await tool.run({ query: 'recept za kolače' });
  assert.equal(seen[0], 'recept za kolače 2026-12-02 December 2026');
});

// Ako je pretraga za zadnju sedmicu prazna, proba se jednom zadnji mjesec, pa tek onda web_no_results.
test('df=w bez rezultata: ponavlja se jednom sa df=m', async () => {
  const freshnessSeen: string[] = [];
  const onlyMonth: SearchProvider = {
    name: 'month',
    async search(_q, _n, _s, freshness) {
      freshnessSeen.push(freshness ?? '-');
      return freshness === 'm' ? [{ title: 'Stariji', url: 'https://r.example/s', domain: 'r.example', snippet: 'izvod' }] : [];
    },
  };
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider: onlyMonth, log: () => {} });
  const res = await tool.run({ query: 'vijesti iz regiona' });
  assert.equal(res.ok, true);
  assert.deepEqual(freshnessSeen, ['w', 'm']);
});

test('df=w i df=m oba prazna: web_no_results nakon dva pokušaja', async () => {
  const freshnessSeen: string[] = [];
  const empty: SearchProvider = {
    name: 'empty',
    async search(_q, _n, _s, freshness) {
      freshnessSeen.push(freshness ?? '-');
      return [];
    },
  };
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider: empty, log: () => {} });
  assert.deepEqual(await tool.run({ query: 'rezultat utakmice' }), { ok: false, error: 'web_no_results' });
  assert.deepEqual(freshnessSeen, ['w', 'm']);
});
