// Direktni chat sa OpenRouterom: tijelo zahtjeva i parsiranje SSE redova (bez mreže).
import { buildOpenRouterBody, parseOpenRouterLine } from '../openrouter-chat';

test('tijelo zahtjeva: samo tekst poruka, stream uključen, bez alata', () => {
  const body = buildOpenRouterBody('nvidia/nemotron:free', [
    { role: 'system', content: 'Budi kratak.' },
    { role: 'user', content: 'Zdravo' },
  ]);
  expect(body).toEqual({
    model: 'nvidia/nemotron:free',
    messages: [
      { role: 'system', content: 'Budi kratak.' },
      { role: 'user', content: 'Zdravo' },
    ],
    stream: true,
  });
  expect(body).not.toHaveProperty('tools');
});

test('SSE: tekst, kraj i greška; ostali redovi se ignorišu', () => {
  expect(parseOpenRouterLine('data: {"choices":[{"delta":{"content":"Zdr"}}]}')).toEqual({ token: 'Zdr' });
  expect(parseOpenRouterLine('data: [DONE]')).toEqual({ done: true });
  expect(parseOpenRouterLine('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}')).toEqual({ done: true });
  expect(parseOpenRouterLine('data: {"error":{"message":"Nema kredita"}}')).toEqual({ error: 'Nema kredita' });
  expect(parseOpenRouterLine(': keep-alive')).toBeNull();
  expect(parseOpenRouterLine('data: {"choices":[{"delta":{}}]}')).toBeNull();
});

test('SSE: neispravan JSON daje grešku, ne pad', () => {
  expect(parseOpenRouterLine('data: {nije json')).toEqual({ error: 'Neispravan odgovor od OpenRoutera.' });
});
