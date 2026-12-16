// DeepSeek na telefonu: lista modela, tijelo zahtjeva i prefiks. Bez stvarne mreže.
import { parseDeepSeekModels } from '../deepseek-models';
import { buildDeepSeekBody, cloudProvider, cloudUpstream } from '../openrouter-chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('lista modela uzima ime kad ga ima', () => {
  expect(parseDeepSeekModels({ data: [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-v4-pro' }] })).toEqual([
    { id: 'deepseek-flash', name: 'DeepSeek Flash' },
    { id: 'deepseek-v4-pro', name: 'deepseek-v4-pro' },
  ]);
});

test('tijelo: razmišljanje isključeno', () => {
  expect(buildDeepSeekBody('deepseek-flash', [{ role: 'user', content: 'u' }]).thinking).toEqual({ type: 'disabled' });
});

test('prefiks deepseek:', () => {
  expect(cloudProvider('deepseek:deepseek-flash')).toBe('deepseek');
  expect(cloudUpstream('deepseek:deepseek-flash')).toBe('deepseek-flash');
});
