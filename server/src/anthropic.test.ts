// Anthropic: oblik poruka i alata, tok odgovora, vraćanje razmišljanja uz alate i greške. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnthropicClient, supportsFallbacks, toAnthropicMessages, toAnthropicTools } from './anthropic.js';
import type { OllamaChatChunk } from './ollama.js';
import { isCloudModel, upstreamModel } from './openrouter.js';

function sse(events: Record<string, unknown>[]): Response {
  const text = events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

const THINKING = { type: 'thinking', thinking: '', signature: 'potpis' };

const TOOL_STREAM = [
  {
    type: 'message_start',
    message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'potpis' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Gledam.' } },
  { type: 'content_block_stop', index: 1 },
  { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_1', name: 'now', input: {} } },
  { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{}' } },
  { type: 'content_block_stop', index: 2 },
  { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 7 } },
  { type: 'message_stop' },
];

test('poruke: sistemske u "system", rezultati alata u jednu poruku, id-jevi se poklapaju', () => {
  const { system, messages } = toAnthropicMessages([
    { role: 'system', content: 'A' },
    { role: 'user', content: 'u' },
    { role: 'system', content: 'B' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'a', arguments: {} } }, { function: { name: 'b', arguments: {} } }] },
    { role: 'tool', content: '1' },
    { role: 'tool', content: '2' },
  ]);
  assert.equal(system, 'A\n\nB');
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user']);
  const uses = messages[1].content as { id: string }[];
  const results = messages[2].content as { tool_use_id: string }[];
  assert.deepEqual(results.map((r) => r.tool_use_id), uses.map((u) => u.id));
});

test('sačuvani sadržaj se vraća neizmijenjen, a poziv bez rezultata dobija grešku', () => {
  const content = [THINKING, { type: 'tool_use', id: 'toolu_1', name: 'now', input: {} }];
  const { messages } = toAnthropicMessages([
    { role: 'user', content: 'u' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'now', arguments: {} }, extra_content: { anthropic: content } }] },
  ]);
  assert.deepEqual(messages[1].content, content);
  assert.deepEqual((messages[2].content as { tool_use_id: string; is_error: boolean }[]).map((r) => [r.tool_use_id, r.is_error]), [['toolu_1', true]]);
});

test('alati dobijaju input_schema', () => {
  const [tool] = toAnthropicTools([{ type: 'function', function: { name: 'a', description: 'd', parameters: { type: 'object', properties: {} } } }]);
  assert.deepEqual(tool, { name: 'a', description: 'd', input_schema: { type: 'object', properties: {} } });
});

test('zamjenski model samo za modele koji ga podržavaju', () => {
  assert.equal(supportsFallbacks('claude-opus-5-5'), true);
  assert.equal(supportsFallbacks('claude-sonnet-5-5'), true);
  assert.equal(supportsFallbacks('claude-haiku-5-5'), false);
});

test('tok: tekst, poziv alata sa sačuvanim sadržajem, ključ samo u zaglavlju, bez temperature', async () => {
  assert.equal(isCloudModel('anthropic:claude-opus-5-5'), true);
  assert.equal(upstreamModel('anthropic:claude-opus-5-5'), 'claude-opus-5-5');
  let seen: { url: string; headers: Headers; body: string } | null = null;
  const client = createAnthropicClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (url, init) => {
      seen = { url: String(url), headers: new Headers(init?.headers), body: String(init?.body) };
      return sse(TOOL_STREAM);
    },
  });
  const chunks: OllamaChatChunk[] = [];
  const stream = await client.chatStream(
    { model: 'anthropic:claude-opus-5-5', messages: [{ role: 'user', content: 'koliko je sati' }], options: { temperature: 0.7, num_predict: 100 } },
    new AbortController().signal
  );
  for await (const c of stream) chunks.push(c);
  assert.equal(chunks[0].message?.content, 'Gledam.');
  const last = chunks[chunks.length - 1];
  assert.equal(last.done_reason, 'tool_calls');
  const call = last.message?.tool_calls?.[0];
  assert.equal(call?.function.name, 'now');
  const blocks = (call?.extra_content as { anthropic: { type: string; signature?: string }[] }).anthropic;
  assert.deepEqual(blocks.map((b) => b.type), ['thinking', 'text', 'tool_use']);
  assert.equal(blocks[0].signature, 'potpis');

  const got = seen as unknown as { url: string; headers: Headers; body: string };
  assert.equal(got.url.startsWith('https://api.anthropic.com/v1/messages'), true);
  assert.equal(got.headers.get('authorization'), 'Bearer tajni-kljuc');
  assert.equal(got.body.includes('tajni-kljuc'), false);
  const sent = JSON.parse(got.body) as Record<string, unknown>;
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.equal(sent.fallbacks, 'default');
  assert.equal('temperature' in sent, false);
});

test('greška nosi HTTP status', async () => {
  const client = createAnthropicClient({
    apiKey: 'k',
    fetchImpl: async () => new Response(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'x' } }), { status: 429 }),
  });
  await assert.rejects(client.chatStream({ model: 'anthropic:claude-haiku-5-5', messages: [{ role: 'user', content: 'hej' }] }, new AbortController().signal), {
    name: 'CloudHttpError',
    status: 429,
  });
});
