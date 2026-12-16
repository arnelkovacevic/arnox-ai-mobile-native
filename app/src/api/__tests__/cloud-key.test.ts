// Ključ korisnika za cloud model ide u zaglavlju "X-Cloud-Key" samo kad postoji. Bez stvarne mreže.
import { fetch as expoFetch } from 'expo/fetch';
import { streamChat } from '../chat';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

async function headersFor(cloudKey?: string): Promise<Record<string, string>> {
  const mock = expoFetch as jest.Mock;
  mock.mockReset();
  mock.mockRejectedValue(new Error('stop'));
  await streamChat({
    serverUrl: 'http://server.test',
    token: 't',
    model: 'kimi:kimi-k3',
    messages: [{ role: 'user', content: 'u' }],
    cloudKey,
    signal: new AbortController().signal,
    onToken: () => {},
  } as unknown as Parameters<typeof streamChat>[0]).catch(() => undefined);
  return (mock.mock.calls[0][1] as { headers: Record<string, string> }).headers;
}

test('zaglavlje s ključem samo za cloud model s ključem', async () => {
  expect((await headersFor('moj-kljuc'))['X-Cloud-Key']).toBe('moj-kljuc');
  expect(await headersFor(undefined)).not.toHaveProperty('X-Cloud-Key');
});
