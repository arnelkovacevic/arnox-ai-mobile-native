// Base64 za ikone: poredi se sa poznatim standardnim vrijednostima (RFC 4648), za sve ostatke modulo 3.
import { toBase64 } from '@/api/favicon';

const text = (s: string) => Uint8Array.from(s.split('').map((c) => c.charCodeAt(0)));

describe('toBase64', () => {
  it('se poklapa sa standardnim vrijednostima', () => {
    expect(toBase64(new Uint8Array())).toBe('');
    expect(toBase64(text('f'))).toBe('Zg==');
    expect(toBase64(text('fo'))).toBe('Zm8=');
    expect(toBase64(text('foo'))).toBe('Zm9v');
    expect(toBase64(text('foobar'))).toBe('Zm9vYmFy');
  });

  it('kodira PNG potpis', () => {
    expect(toBase64(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe('iVBORw==');
  });
});
