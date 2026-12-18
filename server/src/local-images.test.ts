import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalImageClient } from './local-images.js';
import { loadConfig } from './config.js';

test('lokalni servis za slike: lista modela i zahtjev u OpenAI obliku', async () => {
  const calls: { url: string; body: string }[] = [];
  const client = createLocalImageClient({
    baseUrl: 'http://127.0.0.1:9000/v1',
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      return new Response(JSON.stringify(String(url).endsWith('/models') ? { data: [{ id: 'qwen-image' }] } : { data: [{ b64_json: 'AAAA' }] }));
    },
  });
  assert.deepEqual(await client.listModels(), ['qwen-image']);
  assert.equal(await client.generate({ model: 'qwen-image', prompt: 'pas', format: 'portrait' }), 'AAAA');
  assert.equal(calls[1].url, 'http://127.0.0.1:9000/v1/images/generations');
  assert.deepEqual(JSON.parse(calls[1].body), { model: 'qwen-image', prompt: 'pas', size: '1024x1536', n: 1, response_format: 'b64_json' });
});

test('LOCAL_IMAGE_URL smije biti samo na ovom računaru', () => {
  const env = { SERVER_TOKEN: 'x'.repeat(48) };
  assert.equal(loadConfig(env).localImageUrl, '');
  assert.equal(loadConfig({ ...env, LOCAL_IMAGE_URL: 'http://localhost:9000' }).localImageUrl, 'http://localhost:9000');
  assert.throws(() => loadConfig({ ...env, LOCAL_IMAGE_URL: 'http://example.com' }));
});
