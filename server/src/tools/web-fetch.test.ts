// Dohvat bez mreže: DNS i veza su lažni. Samo test stvarne veze ide na lokalni server na 127.0.0.1
// (provjera adrese je u checkTarget, a realNet.send samo šalje i čita).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebError } from '../net/guard.js';
import { fetchPage, realNet, decodeBody, type NetDeps, type RawResponse } from './web-fetch.js';

const ctrl = () => new AbortController().signal;

// Lažna mreža: mapa host -> adrese; mapa "host|putanja" -> odgovor.
function fakeNet(addresses: Record<string, string[]>, replies: Record<string, RawResponse>): NetDeps {
  return {
    async resolve(host) {
      return addresses[host] ?? [];
    },
    async send(url) {
      const key = `${url.hostname}${url.pathname}`;
      const reply = replies[key];
      if (!reply) throw new Error(`nema odgovora za ${key}`);
      return reply;
    },
  };
}

const html = (text: string): RawResponse => ({ status: 200, contentType: 'text/html; charset=utf-8', body: Buffer.from(`<title>T</title><p>${text}</p>`) });

test('odbija host koji se razrješava na privatnu adresu', async () => {
  const net = fakeNet({ 'intranet.example': ['10.1.2.3'] }, {});
  await assert.rejects(fetchPage('https://intranet.example/', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'blocked_address');
});

test('odbija host ako je BILO KOJA adresa privatna (DNS rebinding)', async () => {
  const net = fakeNet({ 'mix.example': ['93.184.216.34', '127.0.0.1'] }, {});
  await assert.rejects(fetchPage('https://mix.example/', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'blocked_address');
});

test('odbija IP literal privatne adrese bez DNS-a', async () => {
  const net = fakeNet({}, {});
  await assert.rejects(fetchPage('http://169.254.169.254/latest', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'blocked_address');
  await assert.rejects(fetchPage('http://[::1]/', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'blocked_address');
});

test('redirect na privatnu adresu je odbijen', async () => {
  const net = fakeNet(
    { 'ok.example': ['93.184.216.34'], 'localhost.example': ['127.0.0.1'] },
    { 'ok.example/': { status: 302, location: 'https://localhost.example/tajno', contentType: '', body: null } }
  );
  await assert.rejects(fetchPage('https://ok.example/', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'blocked_address');
});

test('do tri redirecta prolazi, četvrti se odbija', async () => {
  const addrs = { 'a.example': ['93.184.216.34'] };
  const redirect = (to: string): RawResponse => ({ status: 301, location: to, contentType: '', body: null });
  // Tri redirecta (1->2->3->4) i stranica na /4: prolazi.
  const ok3 = fakeNet(addrs, {
    'a.example/1': redirect('https://a.example/2'),
    'a.example/2': redirect('https://a.example/3'),
    'a.example/3': redirect('https://a.example/4'),
    'a.example/4': html('kraj'),
  });
  const page = await fetchPage('https://a.example/1', ok3, ctrl());
  assert.equal(page.finalUrl.pathname, '/4');

  // Četiri redirecta (1->...->5): odbija se.
  const tooMany = fakeNet(addrs, {
    'a.example/1': redirect('https://a.example/2'),
    'a.example/2': redirect('https://a.example/3'),
    'a.example/3': redirect('https://a.example/4'),
    'a.example/4': redirect('https://a.example/5'),
    'a.example/5': html('previše'),
  });
  await assert.rejects(fetchPage('https://a.example/1', tooMany, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'too_many_redirects');
});

test('samo text/html i text/plain se prihvataju', async () => {
  const addrs = { 'b.example': ['93.184.216.34'] };
  const pdf = fakeNet(addrs, { 'b.example/': { status: 200, contentType: 'application/pdf', body: Buffer.from('%PDF') } });
  await assert.rejects(fetchPage('https://b.example/', pdf, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'unsupported_content');

  const plain = fakeNet(addrs, { 'b.example/': { status: 200, contentType: 'text/plain', body: Buffer.from('tekst') } });
  const page = await fetchPage('https://b.example/', plain, ctrl());
  assert.equal(page.contentType, 'text/plain');
});

test('HTTP status različit od 200 daje grešku sa kodom', async () => {
  const addrs = { 'c.example': ['93.184.216.34'] };
  const net = fakeNet(addrs, { 'c.example/': { status: 404, contentType: 'text/html', body: null } });
  await assert.rejects(fetchPage('https://c.example/', net, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'http_status');
});

test('decodeBody poštuje charset iz zaglavlja', () => {
  // "č" u windows-1250 je 0xE8.
  assert.equal(decodeBody(Buffer.from([0xe8]), 'text/html; charset=windows-1250'), 'č');
  assert.equal(decodeBody(Buffer.from('č', 'utf8'), 'text/html'), 'č');
});

// Stvarna veza na lokalni server: testira limit veličine i vremena.
let local: Server;
let port: number;
before(async () => {
  local = createServer((req, res) => {
    if (req.url === '/big') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(Buffer.alloc(1_200_000, 'a'));
    } else if (req.url === '/small') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('mali');
    }
    // /hang: ne odgovara nikad (test vremena).
  });
  await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', () => resolve()));
  port = (local.address() as AddressInfo).port;
});
after(async () => {
  local.closeAllConnections?.();
  await new Promise<void>((resolve) => local.close(() => resolve()));
});

test('stvarna veza: odgovor preko 1 MB se odbija', async () => {
  const url = new URL(`http://localhost:${port}/big`);
  await assert.rejects(realNet.send(url, { address: '127.0.0.1', family: 4 }, ctrl()), (e: unknown) => e instanceof WebError && e.code === 'too_large');
});

test('stvarna veza: mali odgovor prolazi uz vezu na provjerenu adresu', async () => {
  const url = new URL(`http://this-name-does-not-resolve.invalid:${port}/small`);
  const res = await realNet.send(url, { address: '127.0.0.1', family: 4 }, ctrl());
  assert.equal(res.status, 200);
  assert.equal(res.body?.toString(), 'mali');
});

test('stvarna veza: istek se prekida po isteku vremena', async () => {
  const controller = new AbortController();
  const pending = realNet.send(new URL(`http://localhost:${port}/hang`), { address: '127.0.0.1', family: 4 }, controller.signal);
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(pending, (e: unknown) => e instanceof WebError && e.code === 'timeout');
});
