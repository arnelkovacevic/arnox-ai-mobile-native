// Mistral na telefonu: lista modela, tijelo zahtjeva, sadržaj u dijelovima i prefiks. Bez stvarne mreže.
import { parseMistralModels } from '../mistral-models';
import { buildMistralBody, cloudProvider, cloudUpstream, parseOpenRouterLine } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista uzima samo modele za razgovor, bez ponavljanja', () => {
  const chat = { completion_chat: true };
  const data = [
    { id: 'mistral-small-latest', capabilities: chat },
    { id: 'mistral-small-latest', capabilities: chat },
    { id: 'mistral-embed', capabilities: { completion_chat: false } },
  ];
  expect(parseMistralModels({ data }).map((m) => m.id)).toEqual(['mistral-small-latest']);
});

test('tijelo: nivo razmišljanja po modelu', () => {
  const messages = [{ role: 'user' as const, content: 'u' }];
  expect(buildMistralBody('mistral-small-latest', messages).reasoning_effort).toBe('none');
  expect(buildMistralBody('mistral-large-latest', messages).reasoning_effort).toBe('low');
  expect(buildMistralBody('ministral-8b-latest', messages)).not.toHaveProperty('reasoning_effort');
});

test('sadržaj u dijelovima: razmišljanje se preskače, tekst prikazuje', () => {
  const content = [{ type: 'thinking', thinking: [{ type: 'text', text: 'x' }] }, { type: 'text', text: 'hej' }];
  expect(parseOpenRouterLine(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`)).toEqual({ token: 'hej' });
});

test('prefiks mistral:', () => {
  expect(cloudProvider('mistral:mistral-large-latest')).toBe('mistral');
  expect(cloudUpstream('mistral:mistral-large-latest')).toBe('mistral-large-latest');
});
