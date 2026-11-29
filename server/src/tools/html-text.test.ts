import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, extractTitle, htmlToText, parseDuckDuckGo } from './html-text.js';

test('htmlToText uklanja skripte, stilove i navigaciju i zadržava tekst', () => {
  const html = `<html><head><title>X</title><style>p{color:red}</style></head>
  <body><nav>Meni</nav><script>alert(1)</script><p>Prvi&nbsp;red &amp; test</p><div>Drugi</div>
  <footer>Dno</footer></body></html>`;
  const text = htmlToText(html);
  assert.equal(text, 'Prvi red & test\nDrugi');
});

test('htmlToText uklanja neuparen skript do kraja', () => {
  assert.equal(htmlToText('Uvod <script>var x = 1;'), 'Uvod');
});

test('decodeEntities dekodira numeričke i imenovane entitete', () => {
  assert.equal(decodeEntities('&#269;&#x107; &quot;ok&quot; &lt;b&gt;'), 'čć "ok" <b>');
  assert.equal(decodeEntities('&nepoznato;'), '&nepoznato;');
});

test('extractTitle vraća naslov bez oznaka', () => {
  assert.equal(extractTitle('<head><title> Naslov &amp; <b>x</b></title></head>'), 'Naslov & x');
  assert.equal(extractTitle('<body>bez naslova</body>'), '');
});

test('parseDuckDuckGo čita rezultate iz strukture stranice', () => {
  const html = `
  <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fa&rut=x">Prvi <b>naslov</b></a>
  <a class="result__snippet" href="x">Kratki izvod prvog.</a>
  <a class="result__a" href="https://example.net/b">Drugi</a>
  <a class="result__snippet" href="y">Izvod drugog.</a>`;
  const hits = parseDuckDuckGo(html);
  assert.ok(hits);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].title, 'Prvi naslov');
  assert.equal(hits[0].href, '//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fa&rut=x');
  assert.equal(hits[1].snippet, 'Izvod drugog.');
});

test('parseDuckDuckGo vraća null za stranicu bez očekivane strukture', () => {
  assert.equal(parseDuckDuckGo('<html>Provjerite da niste robot</html>'), null);
});

test('parseDuckDuckGo vraća prazan niz kad nema rezultata', () => {
  assert.deepEqual(parseDuckDuckGo('<html>No results.</html>'), []);
});
