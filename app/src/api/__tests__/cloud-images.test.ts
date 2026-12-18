// Slike na direktnom putu i podatak "prima slike" iz liste modela.
import { parseAnthropicModels } from '../anthropic-models';
import { parseMistralModels } from '../mistral-models';
import { phoneCloudModels } from '../models';
import { buildAnthropicBody, buildMistralBody, buildOpenAiBody, buildOpenRouterBody, streamOpenRouter } from '../openrouter-chat';
import { parseOpenRouterModels } from '../openrouter-models';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const turns = [{ role: 'user' as const, content: 'Šta je ovo?', images: ['/9j/AA'] }];
const url = 'data:image/jpeg;base64,/9j/AA';

test('Chat Completions dobija image_url objekat, a Mistral tekst', () => {
  expect(buildOpenRouterBody('m', turns).messages).toEqual([
    { role: 'user', content: [{ type: 'text', text: 'Šta je ovo?' }, { type: 'image_url', image_url: { url } }] },
  ]);
  expect(buildMistralBody('mistral-large-x', turns).messages).toEqual([
    { role: 'user', content: [{ type: 'text', text: 'Šta je ovo?' }, { type: 'image_url', image_url: url }] },
  ]);
});

test('Anthropic i OpenAI imaju svoje oblike', () => {
  expect(buildAnthropicBody('claude-x', turns).messages).toEqual([
    {
      role: 'user',
      content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AA' } }, { type: 'text', text: 'Šta je ovo?' }],
    },
  ]);
  expect(buildOpenAiBody('gpt-x', turns).input).toEqual([
    { role: 'user', content: [{ type: 'input_text', text: 'Šta je ovo?' }, { type: 'input_image', image_url: url, detail: 'auto' }] },
  ]);
});

test('odbijen zahtjev sa slikom je "no_images", bez slike ostaje greška servera', async () => {
  const { fetch } = jest.requireMock('expo/fetch') as { fetch: jest.Mock };
  fetch.mockResolvedValue({ ok: false, status: 400, text: async () => 'bad request' });
  const opts = { apiKey: 'k', model: 'm', signal: new AbortController().signal, onToken: () => undefined };
  await expect(streamOpenRouter({ ...opts, messages: turns })).rejects.toMatchObject({ code: 'no_images' });
  await expect(streamOpenRouter({ ...opts, messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject({ code: 'server_error' });
});

test('podatak o slikama samo kad ga provajder daje', () => {
  expect(parseOpenRouterModels({ data: [{ id: 'a', architecture: { input_modalities: ['text', 'image'] } }, { id: 'b' }] })).toEqual([
    { id: 'a', name: 'a', vision: true },
    { id: 'b', name: 'b' },
  ]);
  expect(parseAnthropicModels({ data: [{ id: 'claude-a', capabilities: { image_input: { supported: true } } }] })[0].vision).toBe(true);
  expect(parseMistralModels({ data: [{ id: 'm', capabilities: { completion_chat: true, vision: false } }] })[0].vision).toBe(false);
  expect(phoneCloudModels(['a', 'b'], {}, 'openrouter', { a: true }).map((m) => m.supportsVision)).toEqual([true, false]);
});
