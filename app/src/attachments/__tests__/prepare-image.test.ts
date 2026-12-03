// Priprema slike: smanjenje na 1024 px samo kad treba, i procjena veličine iz base64.
import { base64Bytes, resizeTarget } from '../prepare-image';

test('slika manja od 1024 px se ne smanjuje', () => {
  expect(resizeTarget(800, 600)).toBeNull();
  expect(resizeTarget(1024, 768)).toBeNull();
});

test('šira slika: smanjuje se širina na 1024, visoka: visina na 1024', () => {
  expect(resizeTarget(4032, 3024)).toEqual({ width: 1024 });
  expect(resizeTarget(3024, 4032)).toEqual({ height: 1024 });
});

test('nepoznate dimenzije: bez smanjenja', () => {
  expect(resizeTarget(undefined, 3000)).toBeNull();
});

test('veličina iz base64: 4 znaka daju 3 bajta', () => {
  expect(base64Bytes('AAAA')).toBe(3);
  expect(base64Bytes('AAAAAAAA')).toBe(6);
});
