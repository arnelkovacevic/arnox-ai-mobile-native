// Unos adrese servera: dodavanje sheme, čišćenje, odbijanje lošeg formata i porta.
import { parseServerAddress } from '@/storage/backend';

describe('parseServerAddress', () => {
  it('dodaje http:// kad nema sheme i čisti razmake i završni /', () => {
    expect(parseServerAddress(' 203.0.113.10:8787/ ')).toEqual({ ok: true, url: 'http://203.0.113.10:8787' });
    expect(parseServerAddress('100 .122.117.41:8787')).toEqual({ ok: true, url: 'http://203.0.113.10:8787' });
  });

  it('zadržava postojeću shemu i https bez porta (standardni 443)', () => {
    expect(parseServerAddress('https://moj.example.com/')).toEqual({ ok: true, url: 'https://moj.example.com' });
    expect(parseServerAddress('HTTP://192.168.1.10:8080')).toEqual({ ok: true, url: 'http://192.168.1.10:8080' });
  });

  it('odbija prazan unos', () => {
    expect(parseServerAddress('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('odbija http adresu bez porta (server radi na nestandardnom portu)', () => {
    expect(parseServerAddress('203.0.113.10')).toEqual({ ok: false, reason: 'port' });
  });

  it('odbija neispravan format, upit i fragment', () => {
    expect(parseServerAddress('ftp://x.y:21')).toEqual({ ok: false, reason: 'format' });
    expect(parseServerAddress('http://:8787')).toEqual({ ok: false, reason: 'format' });
    expect(parseServerAddress('http://x.y:8787/?a=1')).toEqual({ ok: false, reason: 'format' });
    expect(parseServerAddress('http://x_y:8787')).toEqual({ ok: false, reason: 'format' });
  });
});
