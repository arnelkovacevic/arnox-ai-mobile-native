// Anthropic na telefonu: lista modela, tijelo zahtjeva, redovi toka i prefiks. Bez stvarne mreže.
import { fetchAnthropicModels, parseAnthropicModels } from '../anthropic-models';
import { buildAnthropicBody, cloudProvider, cloudUpstream, parseAnthropicLine } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista uzima samo Claude modele i ime za prikaz', () => {
  expect(parseAnthropicModels({ data: [{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }, { id: 'drugo' }] })).toEqual([
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  ]);
});

test('neispravan ključ i ključ samo u zaglavlju', async () => {
  const fetchImpl = jest.fn(async () => new Response('', { status: 401 }));
  expect(await fetchAnthropicModels('tajni', fetchImpl as unknown as typeof fetch)).toEqual({ ok: false, code: 'unauthorized' });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).not.toContain('tajni');
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tajni');
});

test('tijelo: sistemske upute u "system", bez temperature, zamjenski model samo gdje postoji', () => {
  const messages = [
    { role: 'system' as const, content: 'A' },
    { role: 'user' as const, content: 'u' },
    { role: 'assistant' as const, content: '' },
    { role: 'system' as const, content: 'B' },
  ];
  const opus = buildAnthropicBody('claude-opus-5-5', messages);
  expect(opus.system).toBe('A\n\nB');
  expect(opus.messages).toEqual([{ role: 'user', content: 'u' }]);
  expect(opus.fallbacks).toBe('default');
  expect(opus).not.toHaveProperty('temperature');
  expect(buildAnthropicBody('claude-haiku-5-5', messages)).not.toHaveProperty('fallbacks');
});

test('redovi toka: tekst, kraj, greška i odbijanje', () => {
  expect(parseAnthropicLine('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hej"}}')).toEqual({ token: 'hej' });
  expect(parseAnthropicLine('data: {"type":"message_stop"}')).toEqual({ done: true });
  expect(parseAnthropicLine('data: {"type":"error","error":{"message":"x"}}')).toEqual({ error: 'x' });
  expect(parseAnthropicLine('data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}')).toHaveProperty('token');
  expect(parseAnthropicLine('event: ping')).toBeNull();
});

test('prefiks anthropic:', () => {
  expect(cloudProvider('anthropic:claude-opus-5-5')).toBe('anthropic');
  expect(cloudUpstream('anthropic:claude-opus-5-5')).toBe('claude-opus-5-5');
});
