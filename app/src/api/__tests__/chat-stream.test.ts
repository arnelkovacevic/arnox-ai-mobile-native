/** @jest-environment node */
import { fetch as expoFetch } from 'expo/fetch';
import { ChatError, streamChat } from '@/api/chat';

// Mock za expo/fetch: vraća odgovor čije se tijelo šalje po dijelovima (kao SSE na mreži).
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
const mockFetch = expoFetch as unknown as jest.Mock;

function sseResponse(parts: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
  return { ok: status >= 200 && status < 300, status, body } as unknown as Response;
}

const BASE = {
  serverUrl: 'http://127.0.0.1:8787',
  token: 'tok',
  model: 'qwen3.5:4b',
  messages: [{ role: 'user' as const, content: 'zdravo' }],
};

describe('streamChat (klijent)', () => {
  beforeEach(() => mockFetch.mockReset());

  it('šalje POST /chat s tokenom u zaglavlju i tokene prosljeđuje redom', async () => {
    mockFetch.mockResolvedValue(
      sseResponse([
        'event: token\ndata: {"text":"Zdra"}\n\nevent: tok',
        'en\ndata: {"text":"vo"}\n\nevent: done\ndata: {"model":"m"}\n\n',
      ])
    );
    const got: string[] = [];
    const out = await streamChat({ ...BASE, signal: new AbortController().signal, onToken: (t) => got.push(t) });

    expect(out).toBe('done');
    expect(got.join('')).toBe('Zdravo');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:8787/chat');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ model: 'qwen3.5:4b', messages: BASE.messages });
    // Token nikad u URL-u.
    expect(url).not.toContain('tok');
  });

  it('HTTP 401 daje ChatError unauthorized', async () => {
    mockFetch.mockResolvedValue(sseResponse(['{}'], 401));
    await expect(
      streamChat({ ...BASE, signal: new AbortController().signal, onToken: () => undefined })
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('SSE error događaj model_not_found nosi parametre', async () => {
    mockFetch.mockResolvedValue(
      sseResponse(['event: error\ndata: {"code":"model_not_found","params":{"model":"x:1b"}}\n\n'])
    );
    const err = await streamChat({ ...BASE, signal: new AbortController().signal, onToken: () => undefined }).catch(
      (e: unknown) => e
    );
    expect(err).toBeInstanceOf(ChatError);
    expect((err as ChatError).code).toBe('model_not_found');
    expect((err as ChatError).params).toEqual({ model: 'x:1b' });
  });

  it('tok koji se prekine bez done daje stream_broken', async () => {
    mockFetch.mockResolvedValue(sseResponse(['event: token\ndata: {"text":"a"}\n\n']));
    await expect(
      streamChat({ ...BASE, signal: new AbortController().signal, onToken: () => undefined })
    ).rejects.toMatchObject({ code: 'stream_broken' });
  });

  it('Stop: prekinut signal vraća "aborted" bez greške', async () => {
    const controller = new AbortController();
    mockFetch.mockImplementation(async (_url: string, init: { signal: AbortSignal }) => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(encoder.encode('event: token\ndata: {"text":"a"}\n\n'));
        },
      });
      init.signal.addEventListener('abort', () => undefined);
      controller.abort(); // korisnik pritisne Stop odmah posle prvog tokena
      return { ok: true, status: 200, body } as unknown as Response;
    });
    const out = await streamChat({ ...BASE, signal: controller.signal, onToken: () => undefined });
    expect(out).toBe('aborted');
  });

  it('mrežna greška daje network', async () => {
    mockFetch.mockRejectedValue(new TypeError('Network request failed'));
    await expect(
      streamChat({ ...BASE, signal: new AbortController().signal, onToken: () => undefined })
    ).rejects.toMatchObject({ code: 'network' });
  });
});
