// OpenAI (Responses API): oblik poruka i alata, tok, vraćanje izlaza uz alate i greške. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAiClient, toResponsesInput, toResponsesTools } from './openai.js';
import type { OllamaChatChunk } from './ollama.js';
import { isCloudModel, upstreamModel } from './openrouter.js';

const REASONING = { type: 'reasoning', id: 'rs_1', encrypted_content: 'x' };
const CALL = { type: 'function_call', call_id: 'call_1', name: 'now', arguments: '{}' };

const sse = (events: unknown[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200 });
const signal = () => new AbortController().signal;
const ask = { model: 'openai:gpt-6-luna', messages: [{ role: 'user' as const, content: 'hej' }] };

test('poruke: sistemske u "instructions", izlaz modela se vraća neizmijenjen uz rezultat alata', () => {
  const { instructions, input } = toResponsesInput([
    { role: 'system', content: 'A' },
    { role: 'user', content: 'u' },
    { role: 'system', content: 'B' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'now', arguments: {} }, extra_content: { openai: [REASONING, CALL] } }] },
    { role: 'tool', content: '{}' },
  ]);
  assert.equal(instructions, 'A\n\nB');
  assert.deepEqual(input.slice(1, 3), [REASONING, CALL]);
  assert.deepEqual(input[3], { type: 'function_call_output', call_id: 'call_1', output: '{}' });
});

test('poziv koji nije napravio model dobija id, a bez rezultata grešku', () => {
  const { input } = toResponsesInput([{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'web_search', arguments: { query: 'x' } } }] }]);
  assert.equal(input[0].call_id, input[1].call_id);
  assert.equal(input[1].type, 'function_call_output');
});

test('alati su ravni i bez strict', () => {
  const [tool] = toResponsesTools([{ type: 'function', function: { name: 'a', description: 'd', parameters: { type: 'object' } } }]);
  assert.deepEqual(tool, { type: 'function', name: 'a', description: 'd', parameters: { type: 'object' }, strict: false });
});

test('tok: tekst i poziv alata, ključ samo u zaglavlju, store false, bez temperature', async () => {
  assert.equal(isCloudModel('openai:gpt-6-luna'), true);
  assert.equal(upstreamModel('openai:gpt-6-luna'), 'gpt-6-luna');
  let seen: { url: string; auth: string; body: string } | null = null;
  const client = createOpenAiClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (url, init) => {
      seen = { url: String(url), auth: (init?.headers as Record<string, string>).Authorization, body: String(init?.body) };
      return sse([
        { type: 'response.output_text.delta', delta: 'Gledam.' },
        { type: 'response.output_item.done', item: CALL },
        { type: 'response.completed', response: { output: [REASONING, CALL], usage: { input_tokens: 5, output_tokens: 3 } } },
      ]);
    },
  });
  const chunks: OllamaChatChunk[] = [];
  for await (const c of await client.chatStream({ ...ask, options: { temperature: 0.5 } }, signal())) chunks.push(c);
  assert.equal(chunks[0].message?.content, 'Gledam.');
  assert.equal(chunks[1].done_reason, 'tool_calls');
  assert.deepEqual(chunks[1].message?.tool_calls?.[0].extra_content, { openai: [REASONING, CALL] });
  const got = seen as unknown as { url: string; auth: string; body: string };
  assert.equal(got.url, 'https://api.openai.com/v1/responses');
  assert.equal(got.auth, 'Bearer tajni-kljuc');
  assert.equal(got.body.includes('tajni-kljuc'), false);
  const sent = JSON.parse(got.body) as Record<string, unknown>;
  assert.equal(sent.store, false);
  assert.equal('temperature' in sent, false);
});

test('prazan račun je 402, običan limit ostaje 429', async () => {
  for (const [body, status] of [['{"error":{"code":"insufficient_quota"}}', 402], ['{}', 429]] as const) {
    const client = createOpenAiClient({ apiKey: 'k', fetchImpl: async () => new Response(body, { status: 429 }) });
    await assert.rejects(client.chatStream(ask, signal()), { status });
  }
});
