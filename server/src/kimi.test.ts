// Kimi: vraćanje toka razmišljanja uz alate, tijelo zahtjeva i greške. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKimiClient, KIMI_NO_REASONING, toKimiMessages } from './kimi.js';
import type { OllamaChatChunk } from './ollama.js';
import { isCloudModel, upstreamModel } from './openrouter.js';

const ask = { model: 'kimi:kimi-k3', messages: [{ role: 'user' as const, content: 'hej' }] };
const signal = () => new AbortController().signal;

test('tok razmišljanja iz odgovora vraća se uz poziv alata', async () => {
  assert.equal(isCloudModel('kimi:kimi-k3'), true);
  assert.equal(upstreamModel('kimi:kimi-k3'), 'kimi-k3');
  let body = '';
  const events = [
    { choices: [{ delta: { reasoning_content: 'Raz' } }] },
    { choices: [{ delta: { reasoning_content: 'mišljam' } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'now', arguments: '{}' } }] } }] },
    { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
  ];
  const client = createKimiClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (_url, init) => {
      body = String(init?.body);
      return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200 });
    },
  });
  const chunks: OllamaChatChunk[] = [];
  for await (const c of await client.chatStream({ ...ask, options: { temperature: 0.5 } }, signal())) chunks.push(c);
  const call = chunks[chunks.length - 1].message!.tool_calls![0];
  const sent = JSON.parse(body) as Record<string, unknown>;
  assert.equal(body.includes('tajni-kljuc'), false);
  assert.equal(sent.reasoning_effort, 'low');
  assert.equal('temperature' in sent, false);
  const [msg] = toKimiMessages([{ role: 'assistant', content: '', tool_calls: [call] }]);
  assert.equal(msg.reasoning_content, 'Razmišljam');
  assert.equal('extra_content' in msg.tool_calls![0], false);
});

test('poziv koji nije napravio model dobija zamjenski tekst', () => {
  const [msg] = toKimiMessages([{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'web_search', arguments: {} } }] }]);
  assert.equal(msg.reasoning_content, KIMI_NO_REASONING);
});

test('prazan račun je 402, običan limit ostaje 429', async () => {
  for (const [body, status] of [['{"error":{"type":"exceeded_current_quota_error"}}', 402], ['{}', 429]] as const) {
    const client = createKimiClient({ apiKey: 'k', fetchImpl: async () => new Response(body, { status: 429 }) });
    await assert.rejects(client.chatStream(ask, signal()), { status });
  }
});
