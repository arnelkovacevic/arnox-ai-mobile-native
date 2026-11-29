/** @jest-environment node */
import { SseParser } from '@/api/sse';

describe('SseParser', () => {
  it('parsira jedan događaj iz jednog chunka', () => {
    const p = new SseParser();
    expect(p.push('event: token\ndata: {"text":"a"}\n\n')).toEqual([
      { event: 'token', data: '{"text":"a"}' },
    ]);
  });

  it('spaja događaj koji je podijeljen na više chunkova (i usred reda)', () => {
    const p = new SseParser();
    const parts = ['eve', 'nt: tok', 'en\ndata: {"te', 'xt":"ab"}', '\n', '\n'];
    const out = parts.flatMap((part) => p.push(part));
    expect(out).toEqual([{ event: 'token', data: '{"text":"ab"}' }]);
  });

  it('podržava CRLF kraj reda, čak i kad je CR i LF u različitim chunkovima', () => {
    const p = new SseParser();
    expect(p.push('event: done\r\ndata: {}\r')).toEqual([]);
    expect(p.push('\n\r\n')).toEqual([{ event: 'done', data: '{}' }]);
  });

  it('podržava CR kao kraj reda', () => {
    const p = new SseParser();
    // Drugi CR na kraju bafera može biti početak CRLF, pa se događaj šalje tek uz sljedeći dio.
    expect(p.push('data: x\r\r')).toEqual([]);
    expect(p.push('z')).toEqual([{ event: 'message', data: 'x' }]);
  });

  it('spaja više data redova sa \\n', () => {
    const p = new SseParser();
    expect(p.push('data: prvi\ndata: drugi\n\n')).toEqual([{ event: 'message', data: 'prvi\ndrugi' }]);
  });

  it('ignoriše komentare (ping) i nepoznata polja', () => {
    const p = new SseParser();
    expect(p.push(': ping\n\nid: 7\nretry: 1000\ndata: ok\n\n')).toEqual([
      { event: 'message', data: 'ok' },
    ]);
  });

  it('više događaja u jednom chunku', () => {
    const p = new SseParser();
    expect(p.push('event: token\ndata: 1\n\nevent: token\ndata: 2\n\n')).toEqual([
      { event: 'token', data: '1' },
      { event: 'token', data: '2' },
    ]);
  });

  it('prazan red bez podataka ne šalje događaj', () => {
    const p = new SseParser();
    expect(p.push('\n\n\n')).toEqual([]);
  });

  it('nepotpun događaj na kraju toka se odbacuje', () => {
    const p = new SseParser();
    p.push('event: token\ndata: nedovrsen');
    expect(p.flush()).toEqual([]);
  });

  it('vrijednost bez razmaka poslije dvotačke zadržava se', () => {
    const p = new SseParser();
    expect(p.push('data:bez-razmaka\n\n')).toEqual([{ event: 'message', data: 'bez-razmaka' }]);
  });
});
