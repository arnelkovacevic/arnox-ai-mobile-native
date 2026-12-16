// Mistral: id poziva alata, razmišljanje u dijelovima sadržaja i tijelo zahtjeva. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMistralClient, mistralEffort, toMistralMessages } from './mistral.js';
import type { OllamaChatChunk } from './ollama.js';
import { isCloudModel, upstreamModel } from './openrouter.js';

const signal = () => new AbortController().signal;

test('id poziva ima 9 slova i cifara, rezultat nosi ime alata, sistemske upute su spojene', () => {
  const out = toMistralMessages([
    { role: 'system', content: 'A' },
    { role: 'user', content: 'u' },
    { role: 'system', content: 'B' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'now', arguments: {} } }] },
    { role: 'tool', content: '{}' },
  ]);
  assert.deepEqual(out.map((m) => m.role), ['system', 'user', 'assistant', 'tool']);
  const id = out[2].tool_calls![0].id;
  assert.match(id, /^[a-zA-Z0-9]{9}$/);
  assert.equal(out[3].tool_call_id, id);
  assert.equal(out[3].name, 'now');
});

test('sadržaj u dijelovima: tekst se čita, razmišljanje se vraća uz poziv alata', async () => {
  assert.equal(isCloudModel('mistral:mistral-large-latest'), true);
  assert.equal(upstreamModel('mistral:mistral-large-latest'), 'mistral-large-latest');
  let body = '';
  const events = [
    { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Mislim' }] }] } }] },
    { choices: [{ delta: { content: [{ type: 'text', text: 'Gledam.' }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'now', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] },
  ];
  const client = createMistralClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (_url, init) => {
      body = String(init?.body);
      return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200 });
    },
  });
  const chunks: OllamaChatChunk[] = [];
  const request = { model: 'mistral:mistral-large-latest', messages: [{ role: 'user' as const, content: 'hej' }] };
  for await (const c of await client.chatStream(request, signal())) chunks.push(c);
  assert.equal(chunks.map((c) => c.message?.content ?? '').join(''), 'Gledam.');
  assert.equal(body.includes('tajni-kljuc'), false);
  assert.equal((JSON.parse(body) as { reasoning_effort: string }).reasoning_effort, 'low');
  const call = chunks[chunks.length - 1].message!.tool_calls![0];
  const [msg] = toMistralMessages([{ role: 'assistant', content: '', tool_calls: [call] }]);
  assert.deepEqual(msg.content, [{ type: 'thinking', thinking: [{ type: 'text', text: 'Mislim' }] }]);
});

test('nivo razmišljanja po modelu', () => {
  assert.equal(mistralEffort('mistral-small-latest'), 'none');
  assert.equal(mistralEffort('ministral-8b-latest'), null);
});
