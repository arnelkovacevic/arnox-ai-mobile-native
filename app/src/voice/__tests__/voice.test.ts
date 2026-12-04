/** @jest-environment node */
// Glas u aplikaciji: pretvaranje jačine u talas i mapiranje odgovora servera u greške za korisnika.
import { levelFromMetering, WAVE_BARS } from '@/voice/levels';
import { transcribeVoice } from '@/api/voice';

describe('talas glasa', () => {
  it('jačina se pretvara u 0..1, tiho je najmanje 0.05', () => {
    expect(levelFromMetering(0)).toBe(1);
    expect(levelFromMetering(-60)).toBe(0.05);
    expect(levelFromMetering(-200)).toBe(0.05);
    expect(levelFromMetering(undefined)).toBe(0.05);
    expect(levelFromMetering(-30)).toBeCloseTo(0.5);
  });

  it('talas ima fiksan broj stupaca', () => {
    expect(WAVE_BARS).toBe(36);
  });
});

describe('transcribeVoice', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const reply = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('vraća tekst kad server uspije', async () => {
    globalThis.fetch = reply(200, { text: 'Kako si?' });
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: true, text: 'Kako si?' });
  });

  it('mapira statuse servera na kodove', async () => {
    globalThis.fetch = reply(401, {});
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: false, code: 'unauthorized' });
    globalThis.fetch = reply(503, {});
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: false, code: 'unavailable' });
    globalThis.fetch = reply(504, {});
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: false, code: 'timeout' });
    globalThis.fetch = reply(413, {});
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: false, code: 'too_large' });
  });

  it('nema veze: network', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    expect(await transcribeVoice('http://srv', 't', 'AAAA', 'audio/mp4')).toEqual({ ok: false, code: 'network' });
  });
});
