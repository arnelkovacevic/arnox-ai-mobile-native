// Veze (provajderi): od cloud provajdera aktivni su DeepSeek, OpenAI, Anthropic, Gemini i OpenRouter, Ollama je uvijek dodata, pretraga i grupe.
import { filterProviders, PROVIDERS, providersInGroup } from '../providers';

test('DeepSeek, OpenAI, Anthropic, Gemini i OpenRouter su aktivni među cloud provajderima; ostali su uskoro', () => {
  const cloudActive = providersInGroup(PROVIDERS, 'cloud').filter((p) => p.active).map((p) => p.id);
  expect(cloudActive).toEqual(['openai', 'anthropic', 'gemini', 'openrouter', 'deepseek']);
  expect(PROVIDERS.some((p) => p.id === 'chatgpt')).toBe(false);
  expect(PROVIDERS.find((p) => p.id === 'kimi')?.active).toBe(true);
  expect(PROVIDERS.find((p) => p.id === 'mistral')?.active).toBe(true);
});

test('Ollama je dodata po defaultu (lokalna veza), bez mogućnosti uklanjanja ovdje', () => {
  const ollama = PROVIDERS.find((p) => p.id === 'ollama');
  expect(ollama?.alwaysAdded).toBe(true);
  expect(ollama?.group).toBe('local');
});

test('pretraga po nazivu, bez razlike u velikim slovima', () => {
  expect(filterProviders(PROVIDERS, 'open').map((p) => p.id).sort()).toEqual(['openai', 'openrouter']);
  expect(filterProviders(PROVIDERS, '   ')).toHaveLength(PROVIDERS.length);
  expect(filterProviders(PROVIDERS, 'nepostoji')).toEqual([]);
});

test('grupe pokrivaju sve provajdere bez ponavljanja', () => {
  const total = (['cloud', 'local', 'more'] as const).reduce((n, g) => n + providersInGroup(PROVIDERS, g).length, 0);
  expect(total).toBe(PROVIDERS.length);
});
