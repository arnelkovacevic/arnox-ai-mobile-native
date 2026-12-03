// Detalji modela: parsiranje odgovora servera i mapiranje sposobnosti na "može / ne može".
import { parseModelInfo, fetchModelInfo } from '@/api/models';
import { capabilityLines } from '@/chat/model-capabilities';

describe('parseModelInfo', () => {
  it('čita sažetak i tolerira nepoznata polja', () => {
    const out = parseModelInfo({
      name: 'Gemma4-2b:q4',
      family: 'gemma4',
      parameter_size: '4.65B',
      quantization_level: 'Q4_K_M',
      context_length: 131072,
      capabilities: ['tools', 'vision', 5, 'completion'],
    });
    expect(out).toEqual({
      ok: true,
      info: {
        name: 'Gemma4-2b:q4',
        family: 'gemma4',
        parameterSize: '4.65B',
        quantization: 'Q4_K_M',
        contextLength: 131072,
        capabilities: ['tools', 'vision', 'completion'],
      },
    });
  });

  it('prazna ili nepoznata polja su null, bez naziva je neočekivan odgovor', () => {
    const out = parseModelInfo({ name: 'x', family: '', context_length: 'veliki' });
    expect(out).toEqual({
      ok: true,
      info: { name: 'x', family: null, parameterSize: null, quantization: null, contextLength: null, capabilities: [] },
    });
    expect(parseModelInfo({ capabilities: [] })).toEqual({ ok: false, code: 'unexpected' });
  });
});

describe('fetchModelInfo', () => {
  const ok = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('šalje ime u upitu (encodeURIComponent) i vraća info', async () => {
    let url = '';
    const fake = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ name: 'a:b', capabilities: ['tools'] }), { status: 200 });
    }) as unknown as typeof fetch;
    const out = await fetchModelInfo('http://srv', 't', 'a:b', fake);
    expect(url).toBe('http://srv/models/info?name=a%3Ab');
    expect(out.ok).toBe(true);
  });

  it('mapira statuse na kodove', async () => {
    expect(await fetchModelInfo('http://x', 't', 'm', ok({}, 404))).toEqual({ ok: false, code: 'not_found' });
    expect(await fetchModelInfo('http://x', 't', 'm', ok({}, 401))).toEqual({ ok: false, code: 'unauthorized' });
    expect(await fetchModelInfo('http://x', 't', 'm', ok({}, 503))).toEqual({ ok: false, code: 'unavailable' });
    const broken = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    expect(await fetchModelInfo('http://x', 't', 'm', broken)).toEqual({ ok: false, code: 'unreachable' });
  });
});

describe('capabilityLines', () => {
  it('model sa alatima i slikom: ono što ima je u "može"', () => {
    const out = capabilityLines(['completion', 'tools', 'vision']);
    expect(out.can).toEqual(['canChat', 'canTools', 'canVision']);
    // Razmišljanje i zvuk model nema, pa su u "ne može".
    expect(out.cannot).toEqual(['cannotThinking', 'cannotAudio']);
  });

  it('model bez alata i slike: označava ono što fali', () => {
    const out = capabilityLines(['completion']);
    expect(out.can).toEqual(['canChat']);
    expect(out.cannot).toEqual(['cannotTools', 'cannotVision', 'cannotThinking', 'cannotAudio']);
  });

  it('embedding model (bez completion): nije za chat', () => {
    expect(capabilityLines(['embedding']).cannot).toContain('cannotChat');
  });
});
