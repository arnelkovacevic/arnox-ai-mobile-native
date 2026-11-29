import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebError } from '../net/guard.js';
import { duckDuckGo } from './search.js';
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

test('najviše pet rezultata', async () => {
  const many = Array.from({ length: 8 }, (_, i) => `<a class="result__a" href="https://site${i}.example/">T${i}</a><a class="result__snippet" href="q">s</a>`).join('');
  const hits = await duckDuckGo.search('x', netReturning({ status: 200, contentType: 'text/html', body: Buffer.from(many) }), new AbortController().signal);
  assert.equal(hits.length, 5);
});
