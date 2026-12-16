// OpenAI na telefonu: lista modela, tijelo zahtjeva, redovi toka i prefiks. Bez stvarne mreže.
import { parseOpenAiModels } from '../openai-models';
import { buildOpenAiBody, cloudProvider, cloudUpstream, parseOpenAiLine } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista uzima samo modele za razgovor, noviji prvi', () => {
  const data = ['gpt-6-luna', 'gpt-6.3-astra', 'gpt-image-2.6-flare', 'text-embedding-4', 'gpt-realtime-2.1'].map((id) => ({ id }));
  expect(parseOpenAiModels({ data }).map((m) => m.id)).toEqual(['gpt-6.3-astra', 'gpt-6-luna']);
});

test('tijelo: sistemske upute u "instructions", ništa se ne čuva kod OpenAI-ja', () => {
  const body = buildOpenAiBody('gpt-6-luna', [
    { role: 'system', content: 'A' },
    { role: 'user', content: 'u' },
  ]);
  expect(body.instructions).toBe('A');
  expect(body.input).toEqual([{ role: 'user', content: 'u' }]);
  expect(body.store).toBe(false);
});

test('redovi toka: tekst, kraj i greška', () => {
  expect(parseOpenAiLine('data: {"type":"response.output_text.delta","delta":"hej"}')).toEqual({ token: 'hej' });
  expect(parseOpenAiLine('data: {"type":"response.completed"}')).toEqual({ done: true });
  expect(parseOpenAiLine('data: {"type":"response.failed"}')).toHaveProperty('error');
  expect(parseOpenAiLine('event: ping')).toBeNull();
});

test('prefiks openai:', () => {
  expect(cloudProvider('openai:gpt-6-luna')).toBe('openai');
  expect(cloudUpstream('openai:gpt-6-luna')).toBe('gpt-6-luna');
});
