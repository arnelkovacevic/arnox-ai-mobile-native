/** @jest-environment node */
import { checkHealth } from '@/api/health';

// Lažni fetch: vraća zadani odgovor i bilježi pozive.
function fakeFetch(response: { status: number; body?: unknown } | 'network' | 'hang') {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (response === 'network') throw new TypeError('Network request failed');
    if (response === 'hang') {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      json: async () => response.body,
    };
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const URL_OK = 'https://moj-server.example.com/';

describe('checkHealth', () => {
  it('šalje tačno jedan GET na /health bez tokena i bez tijela', async () => {
    const { fn, calls } = fakeFetch({ status: 200, body: { status: 'ok', api_version: '1', ollama: { reachable: true } } });
    await checkHealth(URL_OK, fn);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://moj-server.example.com/health');
    expect(calls[0].init.method).toBe('GET');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(calls[0].init.body).toBeUndefined();
  });

  it('uspjeh: ok i ollamaReachable', async () => {
    const { fn } = fakeFetch({ status: 200, body: { status: 'ok', api_version: '1', ollama: { reachable: true } } });
    expect(await checkHealth(URL_OK, fn)).toEqual({ kind: 'ok', ollamaReachable: true });
  });

  it('server radi, Ollama nije dostupna', async () => {
    const { fn } = fakeFetch({ status: 200, body: { status: 'ok', api_version: '1', ollama: { reachable: false } } });
    expect(await checkHealth(URL_OK, fn)).toEqual({ kind: 'ok', ollamaReachable: false });
  });

  it('401 se prijavljuje kao unauthorized', async () => {
    const { fn } = fakeFetch({ status: 401, body: { error: 'unauthorized' } });
    expect(await checkHealth(URL_OK, fn)).toEqual({ kind: 'unauthorized' });
  });

  it('neočekivan HTTP status i tuđ JSON se prijavljuju kao unexpected', async () => {
    const { fn: f500 } = fakeFetch({ status: 500 });
    expect(await checkHealth(URL_OK, f500)).toEqual({ kind: 'unexpected', status: 500 });
    const { fn: fOther } = fakeFetch({ status: 200, body: { hello: 'world' } });
    expect(await checkHealth(URL_OK, fOther)).toEqual({ kind: 'unexpected', status: 200 });
  });

  it('mrežna greška', async () => {
    expect(await checkHealth(URL_OK, fakeFetch('network').fn)).toEqual({ kind: 'unreachable' });
  });

  it('isteka vrijeme (timeout)', async () => {
    expect(await checkHealth(URL_OK, fakeFetch('hang').fn, 20)).toEqual({ kind: 'timeout' });
  });

  it('neispravna adresa se ne šalje nigdje', async () => {
    const { fn, calls } = fakeFetch({ status: 200 });
    expect(await checkHealth('nije-adresa', fn)).toEqual({ kind: 'bad-url' });
    expect(calls).toHaveLength(0);
  });
});
