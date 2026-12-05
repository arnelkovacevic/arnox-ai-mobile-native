// Provjera slika: tip po sadržaju (magic bytes), stroga base64 provjera i kodovi grešaka.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeBase64Strict, detectImageMime, IMAGE_MAX_BYTES, parseImageUpload } from './image.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 9)]);
// HEIC: "ftypheic" na pozicijama 4–11 (kontejner, ne JPEG i ne PNG).
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(64, 1)]);

test('tip po sadržaju: JPEG i PNG se prepoznaju, HEIC i tekst ne', () => {
  assert.equal(detectImageMime(JPEG), 'image/jpeg');
  assert.equal(detectImageMime(PNG), 'image/png');
  assert.equal(detectImageMime(HEIC), null);
  assert.equal(detectImageMime(Buffer.from('nije slika')), null);
});

test('base64: ispravan prolazi, neispravan (znakovi, dužina, padding) ne', () => {
  assert.ok(decodeBase64Strict(JPEG.toString('base64')));
  assert.equal(decodeBase64Strict('abc'), null, 'dužina nije djeljiva sa 4');
  assert.equal(decodeBase64Strict('ab!d'), null, 'nevažeći znak');
  assert.equal(decodeBase64Strict(''), null);
});

test('upload: JPEG i PNG prolaze; mime mora odgovarati sadržaju', () => {
  const ok = parseImageUpload({ data: JPEG.toString('base64'), mime: 'image/jpeg' });
  assert.equal(ok.ok, true);
  assert.equal(parseImageUpload({ data: PNG.toString('base64'), mime: 'image/png' }).ok, true);
  assert.deepEqual(parseImageUpload({ data: PNG.toString('base64'), mime: 'image/jpeg' }), { ok: false, status: 415, code: 'image_mismatch' });
});

test('HEIC se odbija (tip ili sadržaj)', () => {
  assert.deepEqual(parseImageUpload({ data: HEIC.toString('base64'), mime: 'image/heic' }), { ok: false, status: 415, code: 'unsupported_type' });
  assert.deepEqual(parseImageUpload({ data: HEIC.toString('base64'), mime: 'image/jpeg' }), { ok: false, status: 415, code: 'image_mismatch' });
});

test('preko 10 MB se odbija (413)', () => {
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(IMAGE_MAX_BYTES - 2, 0)]);
  assert.equal(big.length, IMAGE_MAX_BYTES + 1);
  assert.deepEqual(parseImageUpload({ data: big.toString('base64'), mime: 'image/jpeg' }), { ok: false, status: 413, code: 'too_large' });
});

test('loš oblik tijela i loš base64 daju kodove iz registra', () => {
  assert.deepEqual(parseImageUpload(null), { ok: false, status: 400, code: 'invalid_request' });
  assert.deepEqual(parseImageUpload({ data: 'ab!d', mime: 'image/png' }), { ok: false, status: 400, code: 'bad_data' });
  assert.deepEqual(parseImageUpload({ data: 'x', mime: 'image/gif' }), { ok: false, status: 415, code: 'unsupported_type' });
});

// Ime slike iz aplikacije: čisti se, a neispravno ide na zadano.
import { cleanImageName } from './image.js';
import { test as testName } from 'node:test';
import assert from 'node:assert/strict';

testName('ime slike: čuva Photo-datum-vrijeme, briše nedozvoljene znakove, neispravno ide na zadano', () => {
  assert.equal(cleanImageName('Photo-2026-12-04_13-03-21.jpg', 'slika.jpg'), 'Photo-2026-12-04_13-03-21.jpg');
  assert.equal(cleanImageName('../../etc/a b.png', 'slika.jpg'), 'etcab.png');
  assert.equal(cleanImageName('bez-ekstenzije', 'slika.jpg'), 'slika.jpg');
  assert.equal(cleanImageName(42, 'slika.png'), 'slika.png');
  assert.equal(cleanImageName('x'.repeat(200) + '.jpg', 'slika.jpg').length, 120);
});
