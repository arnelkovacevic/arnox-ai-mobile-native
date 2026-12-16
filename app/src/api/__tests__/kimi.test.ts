// Kimi na telefonu: lista modela, tijelo zahtjeva i prefiks. Bez stvarne mreže.
import { parseKimiModels } from '../kimi-models';
import { buildKimiBody, cloudProvider, cloudUpstream } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista uzima samo Kimi i Moonshot modele, noviji prvi', () => {
  expect(parseKimiModels({ data: [{ id: 'kimi-k3' }, { id: 'kimi-k3.1-pro' }, { id: 'drugo' }] }).map((m) => m.id)).toEqual(['kimi-k3.1-pro', 'kimi-k3']);
});

test('tijelo: niži nivo razmišljanja samo za K3', () => {
  const messages = [{ role: 'user' as const, content: 'u' }];
  expect(buildKimiBody('kimi-k3', messages).reasoning_effort).toBe('low');
  expect(buildKimiBody('kimi-k2.6', messages)).not.toHaveProperty('reasoning_effort');
});

test('prefiks kimi:', () => {
  expect(cloudProvider('kimi:kimi-k3')).toBe('kimi');
  expect(cloudUpstream('kimi:kimi-k3')).toBe('kimi-k3');
});
