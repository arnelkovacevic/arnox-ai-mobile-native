// Javna provjera /ping: uspjeh, greške mreže, isteka vremena, odgovor koji nije Arnox i greška servera.
import { pingServer } from '@/api/ping';

const URL = 'http://203.0.113.10:8787';

function fakeFetch(makeResponse: () => Response | Promise<Response>): typeof fetch {
  return (async () => makeResponse()) as unknown as typeof fetch;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('pingServer', () => {
  it('uspjeh: Arnox server, vraća verziju', async () => {
    const r = await pingServer(URL, { fetchImpl: fakeFetch(() => json({ app: 'arnox', version: '0.1.0' })) });
    expect(r).toEqual({ ok: true, version: '0.1.0' });
  });

  it('greška mreže: nedostupan server', async () => {
    const r = await pingServer(URL, { fetchImpl: fakeFetch(() => Promise.reject(new TypeError('Network request failed'))) });
    expect(r).toEqual({ ok: false, reason: 'unreachable' });
  });

  it('istek vremena: zahtjev se prekida nakon roka', async () => {
    const hang: typeof fetch = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const r = await pingServer(URL, { fetchImpl: hang, timeoutMs: 10 });
    expect(r).toEqual({ ok: false, reason: 'timeout' });
  });

  it('odgovor koji nije Arnox: pogrešno tijelo ili neispravan JSON', async () => {
    expect(await pingServer(URL, { fetchImpl: fakeFetch(() => json({ app: 'nešto drugo', version: '1' })) })).toEqual({ ok: false, reason: 'not-arnox' });
    expect(await pingServer(URL, { fetchImpl: fakeFetch(() => json({ app: 'arnox' })) })).toEqual({ ok: false, reason: 'not-arnox' });
    expect(await pingServer(URL, { fetchImpl: fakeFetch(() => new Response('<html>', { status: 200 })) })).toEqual({ ok: false, reason: 'not-arnox' });
  });

  it('HTTP 4xx (npr. 404) je odgovor koji nije Arnox', async () => {
    expect(await pingServer(URL, { fetchImpl: fakeFetch(() => json({ error: 'not_found' }, 404)) })).toEqual({ ok: false, reason: 'not-arnox' });
  });

  it('HTTP 5xx je greška servera', async () => {
    expect(await pingServer(URL, { fetchImpl: fakeFetch(() => json({ error: 'x' }, 503)) })).toEqual({ ok: false, reason: 'server-error' });
  });
});
