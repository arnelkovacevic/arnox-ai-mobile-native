// Slike za cloud modele: svaki klijent šalje sliku u obliku svog provajdera.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toAnthropicMessages } from './anthropic.js';
import { toGeminiMessages } from './gemini.js';
import { toKimiMessages } from './kimi.js';
import { toMistralMessages } from './mistral.js';
import { toResponsesInput } from './openai.js';
import type { OllamaMessage } from './ollama.js';

const messages: OllamaMessage[] = [
  { role: 'system', content: 'Uputa' },
  { role: 'user', content: 'Šta je na slici?', images: ['/9j/AA'] },
];
const url = 'data:image/jpeg;base64,/9j/AA';
const chatContent = [
  { type: 'text', text: 'Šta je na slici?' },
  { type: 'image_url', image_url: { url } },
];

test('slike: Anthropic dobija base64 blok prije teksta', () => {
  assert.deepEqual(toAnthropicMessages(messages).messages, [
    {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AA' } },
        { type: 'text', text: 'Šta je na slici?' },
      ],
    },
  ]);
});

test('slike: OpenAI Responses dobija input_text i input_image', () => {
  assert.deepEqual(toResponsesInput(messages).input, [
    {
      role: 'user',
      content: [
        { type: 'input_text', text: 'Šta je na slici?' },
        { type: 'input_image', image_url: url, detail: 'auto' },
      ],
    },
  ]);
});

test('slike: Gemini i Kimi dobijaju Chat Completions dijelove', () => {
  assert.deepEqual(toGeminiMessages(messages)[1].content, chatContent);
  assert.deepEqual(toKimiMessages(messages)[1].content, chatContent);
});

test('slike: Mistral traži adresu slike kao tekst', () => {
  assert.deepEqual(toMistralMessages(messages)[1].content, [
    { type: 'text', text: 'Šta je na slici?' },
    { type: 'image_url', image_url: url },
  ]);
});
