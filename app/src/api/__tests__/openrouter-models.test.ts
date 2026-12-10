// OpenRouter na telefonu: parsiranje liste, pretraga, izbor modela i greške (bez mreže).
import { fetchOpenRouterModels, filterModels, parseOpenRouterModels, toggleModel } from '../openrouter-models';

const LIST = [
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'NVIDIA: Nemotron 3 Ultra' },
  { id: 'qwen/qwen-2.5:free', name: 'Qwen 2.5' },
];

test('parsiranje: preskače neispravne stavke, ime pada na id', () => {
  const out = parseOpenRouterModels({
    data: [{ id: 'a/b', name: 'A B' }, { name: 'bez id-a' }, { id: 'c/d' }, null, { id: '' }],
  });
  expect(out).toEqual([
    { id: 'a/b', name: 'A B' },
    { id: 'c/d', name: 'c/d' },
  ]);
  expect(parseOpenRouterModels({ nema: 1 })).toEqual([]);
});

test('pretraga po nazivu i ID-ju, bez razlike u velikim slovima', () => {
  expect(filterModels(LIST, 'NEMOTRON').map((m) => m.id)).toEqual(['nvidia/nemotron-3-ultra-550b-a55b:free']);
  expect(filterModels(LIST, 'qwen').map((m) => m.id)).toEqual(['qwen/qwen-2.5:free']);
  expect(filterModels(LIST, '   ')).toHaveLength(2);
  expect(filterModels(LIST, 'nepostoji')).toEqual([]);
});

test('izbor: dodaje i uklanja, čuva redoslijed', () => {
  let sel = toggleModel([], 'a/b');
  sel = toggleModel(sel, 'c/d');
  expect(sel).toEqual(['a/b', 'c/d']);
  expect(toggleModel(sel, 'a/b')).toEqual(['c/d']);
});

test('lista: bez ključa nema poziva, neispravan ključ je unauthorized', async () => {
  const noCall = jest.fn();
  expect(await fetchOpenRouterModels('  ', noCall as unknown as typeof fetch)).toEqual({ ok: false, code: 'no_key' });
  expect(noCall).not.toHaveBeenCalled();

  const denied = (async () => new Response('x', { status: 401 })) as unknown as typeof fetch;
  expect(await fetchOpenRouterModels('k', denied)).toEqual({ ok: false, code: 'unauthorized' });
});

test('lista: uspješan odgovor šalje ključ samo ka openrouter.ai', async () => {
  let seenUrl = '';
  let seenAuth = '';
  const ok = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    seenAuth = new Headers(init?.headers).get('Authorization') ?? '';
    return new Response(JSON.stringify({ data: LIST }), { status: 200 });
  }) as unknown as typeof fetch;
  const res = await fetchOpenRouterModels('test-key-1', ok);
  expect(seenUrl).toBe('https://openrouter.ai/api/v1/models');
  expect(seenAuth).toBe('Bearer test-key-1');
  expect(res).toEqual({ ok: true, models: LIST });
});
