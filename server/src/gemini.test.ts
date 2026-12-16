// Gemini: oblik poruka i alata, potpis uz poziv alata i rutiranje. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiClient, GEMINI_SKIP_SIGNATURE, toGeminiMessages, toGeminiTools } from './gemini.js';
import { isCloudModel, newSseState, sseLineToChunk, toOpenAiMessages, upstreamModel } from './openrouter.js';

const SIG = { google: { thought_signature: 'abc' } };

test('potpis iz toka se čuva uz poziv i vraća modelu', () => {
  const state = newSseState();
  const delta = { choices: [{ delta: { tool_calls: [{ function: { name: 'now', arguments: '{}' }, extra_content: SIG }] } }] };
  sseLineToChunk(`data: ${JSON.stringify(delta)}`, state);
  const done = sseLineToChunk('data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}', state);
  const call = done?.message?.tool_calls?.[0];
  assert.deepEqual(call?.extra_content, SIG);
  const [msg] = toOpenAiMessages([{ role: 'assistant', content: '', tool_calls: [call!] }]);
  assert.deepEqual(msg.tool_calls?.[0].extra_content, SIG);
});

test('dva poziva bez indeksa ostaju dva poziva', () => {
  const state = newSseState();
  for (const name of ['now', 'list_events']) {
    sseLineToChunk(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ function: { name, arguments: '{}' } }] } }] })}`, state);
  }
  const done = sseLineToChunk('data: [DONE]', state);
  assert.deepEqual(done?.message?.tool_calls?.map((c) => c.function.name), ['now', 'list_events']);
});

test('poruke: jedna sistemska na početku, ime alata uz rezultat, zamjenski potpis kad ga nema', () => {
  const out = toGeminiMessages([
    { role: 'system', content: 'A' },
    { role: 'user', content: 'u' },
    { role: 'system', content: 'B' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'web_search', arguments: { query: 'x' } } }] },
    { role: 'tool', content: '{}' },
  ]);
  assert.deepEqual(out.map((m) => m.role), ['system', 'user', 'assistant', 'tool']);
  assert.equal(out[0].content, 'A\n\nB');
  assert.deepEqual(out[2].tool_calls?.[0].extra_content, { google: { thought_signature: GEMINI_SKIP_SIGNATURE } });
  assert.equal(out[3].name, 'web_search');
});

test('alati: niz dobija "items", alat bez argumenata nema "parameters"', () => {
  const tools = toGeminiTools([
    { type: 'function', function: { name: 'a', parameters: { type: 'object', properties: { ids: { type: 'array' } } } } },
    { type: 'function', function: { name: 'b', parameters: { type: 'object', properties: {} } } },
  ]) as { function: { parameters?: { properties: { ids: { items: unknown } } } } }[];
  assert.deepEqual(tools[0].function.parameters?.properties.ids.items, { type: 'string' });
  assert.equal('parameters' in tools[1].function, false);
});

test('klijent: prefiks se skida, ključ ide samo u zaglavlje, greška nosi status', async () => {
  assert.equal(isCloudModel('gemini:gemini-3.8-flash'), true);
  assert.equal(upstreamModel('gemini:gemini-3.8-flash'), 'gemini-3.8-flash');
  let seen: { url: string; auth: string; body: string } | null = null;
  const client = createGeminiClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (url, init) => {
      seen = { url: String(url), auth: (init?.headers as Record<string, string>).Authorization, body: String(init?.body) };
      return new Response('', { status: 429 });
    },
  });
  await assert.rejects(client.chatStream({ model: 'gemini:gemini-3.8-flash', messages: [{ role: 'user', content: 'hej' }] }, new AbortController().signal), { status: 429 });
  const got = seen as unknown as { url: string; auth: string; body: string };
  assert.equal(got.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(got.auth, 'Bearer tajni-kljuc');
  assert.equal(got.body.includes('tajni-kljuc'), false);
  assert.equal(JSON.parse(got.body).model, 'gemini-3.8-flash');
});
