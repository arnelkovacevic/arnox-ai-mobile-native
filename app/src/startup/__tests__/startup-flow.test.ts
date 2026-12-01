// Početni tok: redoslijed odluke, i pravilo da se adresa sprema tek nakon uspješne provjere.
import { connectServer, connectWithCode, nextStartupStep, pingErrorKey } from '@/startup/startup-flow';

describe('nextStartupStep', () => {
  it('bez adrese ide na unos adrese, bez obzira na sesiju', () => {
    expect(nextStartupStep({ serverSaved: false, sessionValid: false })).toBe('server_setup');
    expect(nextStartupStep({ serverSaved: false, sessionValid: true })).toBe('server_setup');
  });

  it('adresa bez važeće sesije ide na prijavu', () => {
    expect(nextStartupStep({ serverSaved: true, sessionValid: false })).toBe('login');
  });

  it('adresa i važeća sesija idu u chat', () => {
    expect(nextStartupStep({ serverSaved: true, sessionValid: true })).toBe('chat');
  });
});

describe('connectServer', () => {
  it('loša adresa: ne provjerava se mreža i ništa se ne sprema', async () => {
    const ping = jest.fn();
    const save = jest.fn();
    const r = await connectServer('203.0.113.10', { ping, save });
    expect(r).toEqual({ ok: false, key: 'srvPort' });
    expect(ping).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('neuspješna provjera: adresa se NE sprema, poruka prati razlog', async () => {
    const save = jest.fn();
    const r = await connectServer('203.0.113.10:8787', { ping: async () => ({ ok: false, reason: 'timeout' }), save });
    expect(r).toEqual({ ok: false, key: 'srvTimeout' });
    expect(save).not.toHaveBeenCalled();
  });

  it('uspjeh: normalizovana adresa se sprema jednom', async () => {
    const save = jest.fn();
    const ping = jest.fn(async () => ({ ok: true as const, version: '0.1.0' }));
    const r = await connectServer(' 203.0.113.10:8787/ ', { ping, save });
    expect(r).toEqual({ ok: true, url: 'http://203.0.113.10:8787' });
    expect(ping).toHaveBeenCalledWith('http://203.0.113.10:8787');
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('http://203.0.113.10:8787');
  });
});

describe('pingErrorKey', () => {
  it('svaki razlog ima svoju poruku', () => {
    expect(pingErrorKey('unreachable')).toBe('srvUnreachable');
    expect(pingErrorKey('timeout')).toBe('srvTimeout');
    expect(pingErrorKey('not-arnox')).toBe('srvNotArnox');
    expect(pingErrorKey('server-error')).toBe('srvError');
  });
});

describe('connectWithCode (tok odlučivanja sa kodom)', () => {
  const URL_ = 'http://203.0.113.10:8787';
  // Kod generisan na serveru za ovu adresu (isti algoritam, provjeren u Pythonu).
  const CODE = 'ARX-D1T7-8W1T-5WQK-2C1G-5RRK-4CHE-64RK-EBHM-64X3-GDSR-6W-APB0';

  it('neispravan kod: poruka, bez mreže i bez spremanja', async () => {
    const ping = jest.fn();
    const save = jest.fn();
    const r = await connectWithCode(CODE.replace('APB0', 'APB1'), { ping, save });
    expect(r).toEqual({ ok: false, key: 'pairBadCode' });
    expect(ping).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('ispravan kod: provjera /ping adrese iz koda, pa spremanje', async () => {
    const save = jest.fn();
    const ping = jest.fn(async () => ({ ok: true as const, version: '0.1.0' }));
    const r = await connectWithCode(CODE.toLowerCase().replace(/-/g, ' '), { ping, save });
    expect(r).toEqual({ ok: true, url: URL_ });
    expect(ping).toHaveBeenCalledWith(URL_);
    expect(save).toHaveBeenCalledWith(URL_);
  });

  it('ispravan kod, ali server ne odgovara: adresa se NE sprema', async () => {
    const save = jest.fn();
    const r = await connectWithCode(CODE, { ping: async () => ({ ok: false, reason: 'unreachable' }), save });
    expect(r).toEqual({ ok: false, key: 'srvUnreachable' });
    expect(save).not.toHaveBeenCalled();
  });

  it('https adresa iz koda (referentni kod sa servera) dekodira se u tačnu adresu', async () => {
    const save = jest.fn();
    const r = await connectWithCode('ARX-D1T7-8W3K-78QJ-YRBJ-DSQQ-GBK5-F1GP-TW3C-CMQ6-6VVD-AK1G', {
      ping: async () => ({ ok: true as const, version: '0.1.0' }),
      save,
    });
    expect(r).toEqual({ ok: true, url: 'https://arnox.example.com' });
    expect(save).toHaveBeenCalledWith('https://arnox.example.com');
  });
});
