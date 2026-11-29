import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWebSearchTool } from './web-search.js';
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
    assert.equal(query, SECRET_QUERY);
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
  assert.deepEqual(res, { ok: false, error: 'blocked_address' });
  assert.ok(logs.every((l) => !l.includes('interni.example')));
});

test('alat traži potvrdu i nikad ne šalje zahtjev bez nje (potvrda je u appu)', () => {
  const tool = createWebSearchTool({ net: net({ status: 200, contentType: 'text/html', body: null }), provider, log: () => {} });
  assert.equal(tool.requiresConfirmation, true);
  assert.equal(tool.readOnly, true);
});
