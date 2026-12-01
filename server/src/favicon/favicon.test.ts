// Ikone izvora: provjera domene, dohvat sa SSRF zaštitom, tipovi slika, veličina i keš. Mreža je lažna.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAVICON_MAX_BYTES, FaviconService, fetchFavicon, validDomain } from './favicon.js';
import type { NetDeps, RawResponse } from '../tools/web-fetch.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Lažna mreža: javna adresa za svaki host, a odgovor po želji.
function fakeNet(response: Partial<RawResponse>, resolveTo = ['93.184.216.34']) {
  const calls: string[] = [];
  const net: NetDeps = {
    async resolve() {
      return resolveTo;
    },
    async send(url) {
      calls.push(url.toString());
      return { status: 200, contentType: 'image/png', body: PNG, ...response };
    },
  };
  return { net, calls };
}

test('validDomain prihvata javne domene, a odbija IP, localhost i neispravne oblike', () => {
  assert.equal(validDomain('ACMilan.com'), 'acmilan.com');
  assert.equal(validDomain('www.eurosport.com'), 'www.eurosport.com');
  assert.equal(validDomain('127.0.0.1'), null);
  assert.equal(validDomain('localhost'), null);
  assert.equal(validDomain('a..b.com'), null);
  assert.equal(validDomain('-a.com'), null);
  assert.equal(validDomain('x.com/../etc'), null);
});

test('ispravna PNG ikona se vraća sa tipom slike', async () => {
  const { net, calls } = fakeNet({});
  const img = await fetchFavicon('acmilan.com', net);
  assert.deepEqual(img, { type: 'image/png', body: PNG });
  assert.equal(calls[0], 'https://acmilan.com/favicon.ico');
});

test('blokirana (privatna) adresa se ne šalje, ikona je null', async () => {
  const { net, calls } = fakeNet({}, ['10.0.0.5']);
  assert.equal(await fetchFavicon('intranet.example', net), null);
  assert.equal(calls.length, 0);
});

test('odgovor koji nije slika (HTML) se odbija', async () => {
  const { net } = fakeNet({ contentType: 'text/html; charset=utf-8', body: Buffer.from('<html>') });
  assert.equal(await fetchFavicon('example.com', net), null);
});

test('SVG se ne prihvata', async () => {
  const { net } = fakeNet({ contentType: 'image/svg+xml', body: Buffer.from('<svg/>') });
  assert.equal(await fetchFavicon('example.com', net), null);
});

test('prevelika ikona i status različit od 200 se odbijaju', async () => {
  const big = fakeNet({ body: Buffer.alloc(FAVICON_MAX_BYTES + 1) });
  assert.equal(await fetchFavicon('big.example', big.net), null);
  const missing = fakeNet({ status: 404, body: null });
  assert.equal(await fetchFavicon('missing.example', missing.net), null);
});

test('redirect na http (ne https) se ne prati', async () => {
  const { net, calls } = fakeNet({ status: 301, location: 'http://other.example/favicon.ico', body: null });
  assert.equal(await fetchFavicon('start.example', net), null);
  assert.equal(calls.length, 1);
});

test('keš: druga provjera iste domene ne ide na mrežu', async () => {
  const { net, calls } = fakeNet({});
  const service = new FaviconService(net, () => 1_000);
  assert.ok(await service.get('cache.example'));
  assert.ok(await service.get('cache.example'));
  assert.equal(calls.length, 1);
});

test('neuspjeh se pamti kraće, pa se poslije isteka ponovo pokušava', async () => {
  const { net, calls } = fakeNet({ status: 404, body: null });
  let t = 0;
  const service = new FaviconService(net, () => t);
  assert.equal(await service.get('nope.example'), null);
  t = 60 * 60 * 1000; // sat kasnije: još uvijek u kešu neuspjeha
  assert.equal(await service.get('nope.example'), null);
  assert.equal(calls.length, 1);
  t = 25 * 60 * 60 * 1000; // poslije 24 sata: novi pokušaj
  assert.equal(await service.get('nope.example'), null);
  assert.equal(calls.length, 2);
});
