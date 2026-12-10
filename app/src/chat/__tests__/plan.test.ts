/** @jest-environment node */
import { buildRequestMessages, editTarget, estimateTokens, regenerateTarget } from '@/chat/plan';
import { parseModels, fetchModels } from '@/api/models';

describe('regenerate / edit', () => {
  const msgs = [
    { id: 1, role: 'user' as const, content: 'prvo' },
    { id: 2, role: 'bot' as const, content: 'odgovor 1' },
    { id: 3, role: 'user' as const, content: 'drugo' },
    { id: 4, role: 'bot' as const, content: 'odgovor 2' },
  ];

  it('regeneracija cilja zadnju korisničku poruku', () => {
    expect(regenerateTarget(msgs)).toBe(2);
    expect(regenerateTarget([])).toBe(-1);
  });

  it('uređivanje vraća indeks samo za korisničku poruku', () => {
    expect(editTarget(msgs, 1)).toBe(0);
    expect(editTarget(msgs, 2)).toBe(-1); // odgovor se ne uređuje
    expect(editTarget(msgs, 99)).toBe(-1);
  });
});

describe('buildRequestMessages', () => {
  const msgs = [
    { id: 1, role: 'user' as const, content: 'pitanje' },
    { id: 2, role: 'bot' as const, content: 'odgovor' },
  ];

  it('sistemski prompt ide prvi; bez prompta nema system poruke', () => {
    const withPrompt = buildRequestMessages('Budi kratak.', msgs);
    expect(withPrompt[0]).toEqual({ role: 'system', content: 'Budi kratak.' });
    expect(withPrompt.slice(1).map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(buildRequestMessages('   ', msgs).map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('procjena tokena je približno znakovi/4 (označena kao procjena)', () => {
    expect(estimateTokens(['abcd', 'efgh'])).toBe(2);
    expect(estimateTokens(['abcde'])).toBe(2);
    expect(estimateTokens([])).toBe(0);
  });
});

describe('lista modela', () => {
  it('parsira modele i mogućnosti, ignoriše neispravne stavke', () => {
    const out = parseModels({
      models: [
        { name: 'a:1b', supports_tools: true, supports_vision: false, supports_thinking: true },
        { nema: 'ime' },
        { name: 'b:2b' },
      ],
    });
    expect(out).toEqual({
      ok: true,
      models: [
        { name: 'a:1b', displayName: null, provider: 'ollama', supportsTools: true, supportsVision: false, supportsThinking: true, supportsAudio: false },
        { name: 'b:2b', displayName: null, provider: 'ollama', supportsTools: false, supportsVision: false, supportsThinking: false, supportsAudio: false },
      ],
    });
  });

  it('cloud model (provider openrouter) se prepoznaje; nepoznat provider je lokalni', () => {
    const out = parseModels({
      models: [
        { name: 'openrouter:nvidia/nemotron:free', provider: 'openrouter' },
        { name: 'x:1b', provider: 'nešto-novo' },
      ],
    });
    expect(out).toMatchObject({
      ok: true,
      models: [
        { name: 'openrouter:nvidia/nemotron:free', provider: 'openrouter' },
        { name: 'x:1b', provider: 'ollama' },
      ],
    });
  });

  it('nevalidan odgovor je unexpected', () => {
    expect(parseModels({ x: 1 })).toEqual({ ok: false, code: 'unexpected' });
  });

  it('401, 503 i mrežna greška se mapiraju', async () => {
    const fake = (status: number) => (async () => ({ status, ok: status < 300, json: async () => ({}) })) as unknown as typeof fetch;
    expect(await fetchModels('http://x', 't', fake(401))).toEqual({ ok: false, code: 'unauthorized' });
    expect(await fetchModels('http://x', 't', fake(503))).toEqual({ ok: false, code: 'unavailable' });
    const broken = (async () => {
      throw new TypeError('net');
    }) as unknown as typeof fetch;
    expect(await fetchModels('http://x', 't', broken)).toEqual({ ok: false, code: 'unreachable' });
  });
});
