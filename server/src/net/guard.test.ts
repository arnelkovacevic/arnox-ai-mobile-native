import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedAddress, parseHttpUrl, WebError } from './guard.js';

test('blokira privatne, loopback, link-local, CGNAT i rezervisane IPv4 adrese', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.5.5', '172.31.255.1', '100.64.0.1', '169.254.169.254', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1']) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

test('blokira IPv6 loopback, unique-local, link-local, multicast i mapirane privatne adrese', () => {
  for (const ip of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:192.168.1.1', '64:ff9b::a00:1']) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

test('javne adrese su dozvoljene', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.0.1', '2606:4700:4700::1111']) {
    assert.equal(isBlockedAddress(ip), false, ip);
  }
});

test('nevažeća adresa se tretira kao blokirana', () => {
  assert.equal(isBlockedAddress('not-an-ip'), true);
});

test('parseHttpUrl prihvata http i https na standardnom portu', () => {
  assert.equal(parseHttpUrl('https://example.com/a').hostname, 'example.com');
  assert.equal(parseHttpUrl('http://example.com:80/').hostname, 'example.com');
});

test('parseHttpUrl odbija šeme, kredencijale, nestandardni port i nevažeći URL', () => {
  const cases: [string, string][] = [
    ['file:///etc/passwd', 'unsupported_scheme'],
    ['ftp://example.com/', 'unsupported_scheme'],
    ['https://user:pass@example.com/', 'credentials_in_url'],
    ['https://user@example.com/', 'credentials_in_url'],
    ['http://example.com:8080/', 'unsupported_port'],
    ['http://127.0.0.1:11434/api', 'unsupported_port'],
    ['nije url', 'invalid_url'],
  ];
  for (const [raw, code] of cases) {
    assert.throws(
      () => parseHttpUrl(raw),
      (err: unknown) => err instanceof WebError && err.code === code,
      raw
    );
  }
});
