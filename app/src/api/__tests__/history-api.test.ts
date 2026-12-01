/** @jest-environment node */
import { fetch as expoFetch } from 'expo/fetch';
import { streamChat } from '@/api/chat';
import { deleteConversationRemote, HistoryApiError, putConversation } from '@/api/history';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
const mockExpo = expoFetch as unknown as jest.Mock;

const URL_BASE = 'http://203.0.113.10:8787';
const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('izmjena razgovora na serveru (PUT)', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it('šalje samo promijenjena polja, sa tokenom, na ID razgovora', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    await putConversation(URL_BASE, 'tok', UUID, { title: 'Novi naslov' });
    expect(calls[0].url).toBe(`${URL_BASE}/conversations/${UUID}`);
    expect(calls[0].init.method).toBe('PUT');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ title: 'Novi naslov' });
  });

  it('401 je "unauthorized", 500 je "server", greška mreže je "network"', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 401 })) as unknown as typeof fetch;
    await expect(putConversation(URL_BASE, 't', UUID, { pinned: true })).rejects.toMatchObject({ code: 'unauthorized' });
    globalThis.fetch = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    await expect(putConversation(URL_BASE, 't', UUID, { pinned: true })).rejects.toMatchObject({ code: 'server' });
    globalThis.fetch = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    await expect(putConversation(URL_BASE, 't', UUID, { pinned: true })).rejects.toBeInstanceOf(HistoryApiError);
  });
});

describe('brisanje razgovora na serveru (DELETE)', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  it('404 (već obrisano na serveru) je uspjeh', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    await expect(deleteConversationRemote(URL_BASE, 't', UUID)).resolves.toBeUndefined();
  });

  it('500 je greška', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    await expect(deleteConversationRemote(URL_BASE, 't', UUID)).rejects.toMatchObject({ code: 'server' });
  });
});

describe('/chat sa ID-jevima razgovora', () => {
  beforeEach(() => mockExpo.mockReset());

  it('tijelo zahtjeva dobija conversation_id, user_message_id i assistant_message_id', async () => {
    const parts = ['event: done\ndata: {}\n\n'];
    const encoder = new TextEncoder();
    mockExpo.mockResolvedValue({
      ok: true,
      status: 200,
      body: new ReadableStream<Uint8Array>({
        start(c) {
          for (const p of parts) c.enqueue(encoder.encode(p));
          c.close();
        },
      }),
    });
    await streamChat({
      serverUrl: URL_BASE,
      token: 'tok',
      model: 'm',
      messages: [{ role: 'user', content: 'x' }],
      signal: new AbortController().signal,
      onToken: () => undefined,
      history: { conversationId: UUID, userMessageId: UUID, assistantMessageId: UUID },
    });
    const body = JSON.parse(String(mockExpo.mock.calls[0][1].body));
    expect(body.conversation_id).toBe(UUID);
    expect(body.user_message_id).toBe(UUID);
    expect(body.assistant_message_id).toBe(UUID);
  });

  it('bez history polja tijelo nema ID-jeve (kompatibilno sa starim klijentom)', async () => {
    mockExpo.mockResolvedValue({ ok: true, status: 200, body: new ReadableStream<Uint8Array>({ start(c) { c.close(); } }) });
    await streamChat({
      serverUrl: URL_BASE,
      token: 'tok',
      model: 'm',
      messages: [{ role: 'user', content: 'x' }],
      signal: new AbortController().signal,
      onToken: () => undefined,
    }).catch(() => undefined);
    const body = JSON.parse(String(mockExpo.mock.calls[0][1].body));
    expect('conversation_id' in body).toBe(false);
  });
});
