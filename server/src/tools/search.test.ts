import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebError } from '../net/guard.js';
import { braveSearch, duckDuckGo } from './search.js';
import type { NetDeps, RawResponse } from './web-fetch.js';

function netReturning(reply: RawResponse): NetDeps {
  return {
    async resolve() {
      return ['93.184.216.34'];
    },
    async send() {
      return reply;
    },
  };
}

const page = `
<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.org%2Fvijesti&rut=1">Vijesti &amp; više</a>
<a class="result__snippet" href="x">Najnovije vijesti iz regiona.</a>
<a class="result__a" href="javascript:alert(1)">Loš link</a>
<a class="result__snippet" href="y">Izvod loše stranice.</a>
<a class="result__a" href="https://example.net/c">Treći</a>
<a class="result__snippet" href="z">Izvod trećeg.</a>`;

test('pretraga vraća rezultate sa domenom i odbacuje adrese koje nisu http(s)', async () => {
  const hits = await duckDuckGo.search('vijesti', netReturning({ status: 200, contentType: 'text/html', body: Buffer.from(page) }), new AbortController().signal);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].url, 'https://www.example.org/vijesti');
  assert.equal(hits[0].domain, 'example.org');
  assert.equal(hits[0].title, 'Vijesti & više');
  assert.equal(hits[1].domain, 'example.net');
});

test('stranica bez očekivane strukture daje search_unavailable, ne prazan rezultat', async () => {
  await assert.rejects(
    duckDuckGo.search('x', netReturning({ status: 200, contentType: 'text/html', body: Buffer.from('<html>captcha</html>') }), new AbortController().signal),
    (e: unknown) => e instanceof WebError && e.code === 'search_unavailable'
  );
});

test('pretraživač vrati status različit od 200 (npr. 202): search_unavailable, ne web_failed', async () => {
  await assert.rejects(
    duckDuckGo.search('x', netReturning({ status: 202, contentType: 'text/html', body: null }), new AbortController().signal),
    (e: unknown) => e instanceof WebError && e.code === 'search_unavailable'
  );
});

test('Brave: rezultati iz JSON-a, oznake uklonjene, ključ u zaglavlju, svježina pw/pm', async () => {
  const realFetch = globalThis.fetch;
  let seen: { url: string; key: string | null } | null = null;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    seen = { url: String(input), key: new Headers(init?.headers).get('X-Subscription-Token') };
    return new Response(
      JSON.stringify({
        web: {
          results: [
            { title: 'Arsenal <strong>2-4</strong> Real', url: 'https://www.example.org/utakmica', description: 'Rezultat <strong>utakmice</strong>.' },
            { title: 'Loš', url: 'javascript:alert(1)', description: 'x' },
          ],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;
  try {
    const hits = await braveSearch('TEST-KLJUC').search('rezultat', netReturning({ status: 200, contentType: 'text/html', body: null }), new AbortController().signal, 'w');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].title, 'Arsenal 2-4 Real');
    assert.equal(hits[0].snippet, 'Rezultat utakmice.');
    assert.equal(hits[0].domain, 'example.org');
    assert.ok(seen);
    assert.equal(seen!.key, 'TEST-KLJUC');
    assert.match(seen!.url, /freshness=pw/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Brave: onRequest se zove za svaki poziv (i kad pretraga padne)', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => new Response('{}', { status: 422 })) as typeof fetch;
  try {
    await assert.rejects(braveSearch('x', () => calls++).search('a', netReturning({ status: 200, contentType: 'text/html', body: null }), new AbortController().signal));
    await assert.rejects(braveSearch('x', () => calls++).search('b', netReturning({ status: 200, contentType: 'text/html', body: null }), new AbortController().signal));
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Brave: neuspjeh (npr. 401/429) daje search_unavailable', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{}', { status: 429 })) as typeof fetch;
  try {
    await assert.rejects(
      braveSearch('x').search('y', netReturning({ status: 200, contentType: 'text/html', body: null }), new AbortController().signal),
      (e: unknown) => e instanceof WebError && e.code === 'search_unavailable'
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('najviše pet rezultata', async () => {
  const many = Array.from({ length: 8 }, (_, i) => `<a class="result__a" href="https://site${i}.example/">T${i}</a><a class="result__snippet" href="q">s</a>`).join('');
  const hits = await duckDuckGo.search('x', netReturning({ status: 200, contentType: 'text/html', body: Buffer.from(many) }), new AbortController().signal);
  assert.equal(hits.length, 5);
});

test('filter svježine: vijesti i rezultati traže zadnju sedmicu, ostalo zadnji mjesec', async () => {
  const { freshnessFor } = await import('./search.js');
  assert.equal(freshnessFor('vijesti iz regiona'), 'w');
  assert.equal(freshnessFor('rezultat utakmice Liga prvaka'), 'w');
  assert.equal(freshnessFor('vrijeme u Sarajevu'), 'w');
  assert.equal(freshnessFor('recept za kolače'), 'm');
  // "kurs" sam po sebi nije vremenski osjetljiv (predmet), a kurs uz valutu jeste.
  assert.equal(freshnessFor('kurs njemačkog za početnike'), 'm');
  assert.equal(freshnessFor('kurs eura danas'), 'w');
  assert.equal(freshnessFor('kurs dolara'), 'w');
});

test('provajder šalje parametar df (svježina) uz upit', async () => {
  let sent = '';
  const net: NetDeps = {
    async resolve() {
      return ['93.184.216.34'];
    },
    async send(url) {
      sent = url.toString();
      return { status: 200, contentType: 'text/html', body: Buffer.from(page) };
    },
  };
  await duckDuckGo.search('vijesti', net, new AbortController().signal, 'w');
  assert.ok(sent.includes('df=w'), sent);
  await duckDuckGo.search('recept', net, new AbortController().signal);
  assert.ok(!sent.includes('df='), sent);
});
