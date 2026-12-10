// OpenRouter klijent: prefiksi modela, lista iz env-a, adresa, SSE parser, mapiranje poruka i zahtjev (bez mreže).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CloudHttpError,
  CloudUnsupportedError,
  cloudModelId,
  createOpenRouterClient,
  isCloudModel,
  parseModelLabels,
  parseModelList,
  parseSse,
  sseLineToChunk,
  toOpenAiMessages,
  upstreamModel,
  validateBaseUrl,
} from './openrouter.js';

function streamOf(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
}

async function collect(gen: AsyncGenerator<unknown>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const item of gen) out.push(item);
  return out;
}

test('prefiks modela: dodavanje, provjera i skidanje', () => {
  const id = cloudModelId('nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(id, 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(isCloudModel(id), true);
  assert.equal(isCloudModel('Gemma4-2b:q4'), false);
  assert.equal(upstreamModel(id), 'nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(upstreamModel('Gemma4-2b:q4'), 'Gemma4-2b:q4');
});

test('lista modela iz OPENROUTER_MODELS: zarezi, razmaci, prazne stavke', () => {
  assert.deepEqual(parseModelList(undefined), []);
  assert.deepEqual(parseModelList(''), []);
  assert.deepEqual(parseModelList(' a/b:free , , c/d '), ['a/b:free', 'c/d']);
});

test('stavka "id=Ime" daje ime za prikaz, bez imena ostaje samo id', () => {
  const raw = 'nvidia/nemotron-3-ultra-550b-a55b:free=Nemotron-550b, c/d , e/f=';
  assert.deepEqual(parseModelList(raw), ['nvidia/nemotron-3-ultra-550b-a55b:free', 'c/d', 'e/f']);
  assert.deepEqual(parseModelLabels(raw), { 'nvidia/nemotron-3-ultra-550b-a55b:free': 'Nemotron-550b' });
});

test('adresa mora biti https i normalizuje se bez završnog /', () => {
  assert.equal(validateBaseUrl('https://openrouter.ai/api/v1/'), 'https://openrouter.ai/api/v1');
  assert.throws(() => validateBaseUrl('http://openrouter.ai/api/v1'), /https/);
  assert.throws(() => validateBaseUrl('nije-url'));
});

test('SSE red: sadržaj, kraj, greška i ignorisani redovi', () => {
  assert.deepEqual(sseLineToChunk('data: {"choices":[{"delta":{"content":"Zdravo"}}]}'), {
    message: { content: 'Zdravo' },
  });
  assert.deepEqual(sseLineToChunk('data: [DONE]'), { message: undefined, done: true, done_reason: 'stop' });
  assert.deepEqual(sseLineToChunk('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}'), {
    message: undefined,
    done: true,
    done_reason: 'stop',
  });
  assert.deepEqual(sseLineToChunk('data: {"error":{"message":"Nema kredita"}}'), { error: 'Nema kredita' });
  assert.deepEqual(sseLineToChunk('data: {nije json'), { error: 'Neispravan odgovor od OpenRoutera.' });
  assert.equal(sseLineToChunk(': keep-alive'), null);
  assert.equal(sseLineToChunk('data: '), null);
  assert.equal(sseLineToChunk('data: {"choices":[{"delta":{}}]}'), null);
});

test('parseSse: red razdvojen između dva chunka i kraj [DONE]', async () => {
  const part1 = 'data: {"choices":[{"delta":{"content":"Za"}}]}\n\ndata: {"choices":[{"delta":{"con';
  const part2 = 'tent":"vo"}}]}\n\ndata: [DONE]\n';
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(part1));
      controller.enqueue(new TextEncoder().encode(part2));
      controller.close();
    },
  });
  const chunks = await collect(parseSse(stream));
  assert.deepEqual(
    chunks.map((c) => (c as { message?: { content?: string } }).message?.content),
    ['Za', 'vo', undefined]
  );
  assert.deepEqual(chunks[2], { message: undefined, done: true, done_reason: 'stop' });
});

test('poruke: tekst prolazi, slike se odbijaju jasno', () => {
  assert.deepEqual(toOpenAiMessages([{ role: 'user', content: 'Zdravo' }]), [{ role: 'user', content: 'Zdravo' }]);
  assert.throws(
    () => toOpenAiMessages([{ role: 'user', content: 'x', images: ['AAAA'] }]),
    CloudUnsupportedError
  );
});

test('poruke: poziv alata dobija id, rezultat se vezuje za isti id (redom)', () => {
  const out = toOpenAiMessages([
    { role: 'user', content: 'Koliko je 2+2?' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [
        { function: { name: 'calc', arguments: { expr: '2+2' } } },
        { function: { name: 'now', arguments: {} } },
      ],
    },
    { role: 'tool', content: '{"ok":true,"result":4}', tool_name: 'calc' },
    { role: 'tool', content: '{"ok":true,"result":"danas"}', tool_name: 'now' },
  ]);
  assert.deepEqual(out[1], {
    role: 'assistant',
    content: null,
    tool_calls: [
      { id: 'call_1', type: 'function', function: { name: 'calc', arguments: '{"expr":"2+2"}' } },
      { id: 'call_2', type: 'function', function: { name: 'now', arguments: '{}' } },
    ],
  });
  assert.deepEqual(out[2], { role: 'tool', content: '{"ok":true,"result":4}', tool_call_id: 'call_1' });
  assert.deepEqual(out[3], { role: 'tool', content: '{"ok":true,"result":"danas"}', tool_call_id: 'call_2' });
});

test('SSE: fragmenti poziva alata se spoje i izlaze kao poziv uz kraj toka', async () => {
  const lines = [
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"calc","arguments":""}}]}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"expr\\":"}}]}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"2+2\\"}"}}]}}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}',
  ].join('\n') + '\n';
  const chunks = await collect(parseSse(streamOf(lines)));
  assert.equal(chunks.length, 1);
  assert.deepEqual(chunks[0], {
    message: { tool_calls: [{ function: { name: 'calc', arguments: { expr: '2+2' } } }] },
    done: true,
    done_reason: 'tool_calls',
  });
});

test('klijent: alati se šalju uz zahtjev, u OpenAI obliku', async () => {
  let sentBody: Record<string, unknown> = {};
  const fakeFetch = async (_input: string | URL, init?: RequestInit): Promise<Response> => {
    sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(streamOf('data: [DONE]\n'), { status: 200 });
  };
  const client = createOpenRouterClient({ apiKey: 'k', fetchImpl: fakeFetch });
  const tools = [{ type: 'function', function: { name: 'now', description: 'Vrijeme', parameters: { type: 'object', properties: {} } } }];
  await collect(
    await client.chatStream(
      { model: 'openrouter:m', messages: [{ role: 'user', content: 'x' }], tools },
      new AbortController().signal
    )
  );
  assert.deepEqual(sentBody.tools, tools);
});

test('klijent: prazan ključ se odbija, bez mreže', () => {
  assert.throws(() => createOpenRouterClient({ apiKey: '   ' }), /OPENROUTER_API_KEY/);
});

test('klijent: zahtjev ide na /chat/completions sa ključem i bez prefiksa, odgovor se čita', async () => {
  let seenUrl = '';
  let seenInit: RequestInit | undefined;
  const fakeFetch = async (input: string | URL, init?: RequestInit): Promise<Response> => {
    seenUrl = String(input);
    seenInit = init;
    return new Response(
      streamOf('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n'),
      { status: 200 }
    );
  };
  const client = createOpenRouterClient({ apiKey: 'test-key-123', fetchImpl: fakeFetch });
  const gen = await client.chatStream(
    {
      model: 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free',
      messages: [{ role: 'user', content: 'Pozdrav' }],
      options: { temperature: 0.2, num_predict: 64 },
    },
    new AbortController().signal
  );
  const chunks = await collect(gen);
  assert.equal(seenUrl, 'https://openrouter.ai/api/v1/chat/completions');
  const headers = new Headers(seenInit?.headers);
  assert.equal(headers.get('Authorization'), 'Bearer test-key-123');
  const sent = JSON.parse(String(seenInit?.body)) as Record<string, unknown>;
  assert.equal(sent.model, 'nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(sent.stream, true);
  assert.equal(sent.temperature, 0.2);
  assert.equal(sent.max_tokens, 64);
  assert.equal(chunks.length, 2);
});

test('klijent: HTTP greška vraća CloudHttpError bez teksta odgovora', async () => {
  const fakeFetch = async (): Promise<Response> => new Response('tajna poruka od servisa', { status: 401 });
  const client = createOpenRouterClient({ apiKey: 'k', fetchImpl: fakeFetch });
  await assert.rejects(
    () => client.chatStream({ model: 'openrouter:x', messages: [] }, new AbortController().signal),
    (err: unknown) => err instanceof CloudHttpError && err.status === 401 && !String(err.message).includes('tajna')
  );
});
