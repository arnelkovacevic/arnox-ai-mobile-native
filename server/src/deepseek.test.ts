// DeepSeek: tijelo zahtjeva, ključ i greške. Bez stvarne mreže.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeepSeekClient } from './deepseek.js';
import { isCloudModel, upstreamModel } from './openrouter.js';

test('prefiks se skida, ključ ide samo u zaglavlje, razmišljanje isključeno, 402 za prazan račun', async () => {
  assert.equal(isCloudModel('deepseek:deepseek-flash'), true);
  assert.equal(upstreamModel('deepseek:deepseek-flash'), 'deepseek-flash');
  let seen: { url: string; auth: string; body: string } | null = null;
  const client = createDeepSeekClient({
    apiKey: 'tajni-kljuc',
    fetchImpl: async (url, init) => {
      seen = { url: String(url), auth: (init?.headers as Record<string, string>).Authorization, body: String(init?.body) };
      return new Response('', { status: 402 });
    },
  });
  await assert.rejects(client.chatStream({ model: 'deepseek:deepseek-flash', messages: [{ role: 'user', content: 'hej' }] }, new AbortController().signal), { status: 402 });
  const got = seen as unknown as { url: string; auth: string; body: string };
  assert.equal(got.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(got.auth, 'Bearer tajni-kljuc');
  assert.equal(got.body.includes('tajni-kljuc'), false);
  const sent = JSON.parse(got.body) as { model: string; thinking: unknown };
  assert.equal(sent.model, 'deepseek-flash');
  assert.deepEqual(sent.thinking, { type: 'disabled' });
});
