// Gemini na telefonu: lista modela (samo za razgovor, bez prefiksa) i prepoznavanje provajdera.
import { fetchGeminiModels, parseGeminiModels } from '../gemini-models';
import { phoneCloudModels, parseModels } from '../models';
import { cloudProvider, cloudUpstream } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista: skida "models/", izbacuje modele koji nisu za razgovor, noviji prvi', () => {
  const body = { data: ['models/gemini-3.5-flash-lite', 'models/gemini-3.8-flash', 'models/gemini-embedding-001', 'gemini-4-live', 'models/veo-3'].map((id) => ({ id })) };
  expect(parseGeminiModels(body).map((m) => m.id)).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
});

test('neispravan ključ (400) je "unauthorized"', async () => {
  const fake = (async () => ({ ok: false, status: 400 })) as unknown as typeof fetch;
  expect(await fetchGeminiModels('x', fake)).toEqual({ ok: false, code: 'unauthorized' });
});

test('prefiks "gemini:" određuje provajdera i ime modela', () => {
  expect(cloudProvider('gemini:gemini-3.8-flash')).toBe('gemini');
  expect(cloudUpstream('gemini:gemini-3.8-flash')).toBe('gemini-3.8-flash');
  expect(cloudProvider('qwen3.5:4b')).toBeNull();
  expect(phoneCloudModels(['gemini-3.8-flash'], {}, 'gemini')[0]).toMatchObject({ name: 'gemini:gemini-3.8-flash', provider: 'gemini' });
  const parsed = parseModels({ models: [{ name: 'gemini:x', provider: 'gemini' }] });
  expect(parsed.ok && parsed.models[0].provider).toBe('gemini');
});
