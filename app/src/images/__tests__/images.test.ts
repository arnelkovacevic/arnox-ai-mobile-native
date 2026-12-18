import { cloudImageRequest, generateCloudImage, imageFromResponse } from '@/api/image-gen';
import { parseImageModels } from '@/api/image-models';
import { generateLocalImage } from '@/api/images';

const input = { model: 'm', prompt: 'p', format: 'square' as const };
const reply = (ok: boolean, status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok, status, json: async () => body, text: async () => JSON.stringify(body) });

test('samo modeli koji prave slike', () => {
  const data = { data: [{ id: 'gpt-image-2' }, { id: 'gpt-5.6' }, { id: 'models/gemini-3-pro-image' }] };
  expect(parseImageModels('openai', data).map((m) => m.id)).toEqual(['gpt-image-2']);
  expect(parseImageModels('gemini', data).map((m) => m.id)).toEqual(['gpt-image-2', 'gemini-3-pro-image']);
});

test('cloud zahtjev ide provajderu, ne serveru, i ključ je samo u zaglavlju', () => {
  for (const provider of ['openai', 'gemini', 'openrouter'] as const) {
    const req = cloudImageRequest(provider, 'kljuc', 'm', 'p', 'portrait');
    expect(req.url).toMatch(/^https:\/\/(api\.openai\.com|generativelanguage\.googleapis\.com|openrouter\.ai)\//);
    expect(req.url).not.toContain('kljuc');
    expect(JSON.stringify(req.body)).not.toContain('kljuc');
  }
});

test('slika iz odgovora i greške provajdera', async () => {
  expect(imageFromResponse('openai', { data: [{ b64_json: 'A' }] })).toBe('A');
  expect(imageFromResponse('gemini', { steps: [{ type: 'model_output', content: [{ type: 'image', data: 'B' }] }] })).toBe('B');
  const code = async (status: number, body: unknown) => {
    const res = await generateCloudImage('openai', 'k', input, reply(false, status, body) as unknown as typeof fetch);
    return res.ok ? '' : res.error.code;
  };
  expect(await code(401, {})).toBe('cloud_bad_key');
  expect(await code(429, { error: { code: 'insufficient_quota' } })).toBe('cloud_no_credit');
  expect(await code(400, { error: { code: 'moderation_blocked' } })).toBe('image_refused');
});

test('lokalni model ide preko servera', async () => {
  const fetchImpl = reply(false, 502, { error: 'image_local_error' });
  const res = await generateLocalImage('http://s', 't', input, fetchImpl as unknown as typeof fetch);
  expect(res).toEqual({ ok: false, error: { code: 'image_local_error' } });
  expect(fetchImpl.mock.calls[0][0]).toBe('http://s/images/generate');
});
