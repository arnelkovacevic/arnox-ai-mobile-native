// Klijent za POST {adresa}/chat (SSE). Koristi expo/fetch jer on podržava čitanje tijela odgovora
// (streaming) na iOS, Androidu i webu. Token ide u zaglavlju Authorization, nikad u URL-u.
import { fetch as expoFetch } from 'expo/fetch';
import { SseParser } from './sse';

export type ChatErrorCode =
  | 'no_server'
  | 'no_token'
  | 'unauthorized'
  | 'invalid_request'
  | 'too_large'
  | 'unsupported'
  | 'rate_limited'
  | 'model_not_found'
  | 'ollama_unavailable'
  | 'ollama_error'
  | 'timeout'
  | 'network'
  | 'stream_broken'
  | 'server_error';

export class ChatError extends Error {
  constructor(
    public readonly code: ChatErrorCode,
    public readonly params: Record<string, string> = {}
  ) {
    super(code);
    this.name = 'ChatError';
  }
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface StreamOptions {
  serverUrl: string;
  token: string;
  model: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  onToken: (text: string) => void;
}

export type StreamOutcome = 'done' | 'aborted';

function statusToCode(status: number): ChatErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 400) return 'invalid_request';
  if (status === 413) return 'too_large';
  if (status === 415) return 'unsupported';
  if (status === 429) return 'rate_limited';
  return 'server_error';
}

// Šalje jedan zahtjev i čita SSE tok. Vraća 'aborted' ako je korisnik zaustavio odgovor.
export async function streamChat(options: StreamOptions): Promise<StreamOutcome> {
  const { serverUrl, token, model, messages, signal, onToken } = options;

  let res: Response;
  try {
    res = await expoFetch(`${serverUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ model, messages }),
      signal,
    });
  } catch {
    if (signal.aborted) return 'aborted';
    throw new ChatError('network');
  }

  if (!res.ok) throw new ChatError(statusToCode(res.status));
  if (!res.body) throw new ChatError('stream_broken');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let finished = false;
  // Stop: otkazivanje čitača zatvara tok odmah, bez čekanja na sljedeći red.
  const onAbort = () => {
    reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', onAbort, { once: true });
  // Stop je pritisnut dok je zahtjev još bio u toku: ne čitamo ništa.
  if (signal.aborted) {
    onAbort();
    return 'aborted';
  }

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      for (const event of parser.push(text)) {
        if (event.event === 'token') {
          const payload = JSON.parse(event.data) as { text?: unknown };
          if (typeof payload.text === 'string') onToken(payload.text);
        } else if (event.event === 'done') {
          finished = true;
          return 'done';
        } else if (event.event === 'error') {
          const payload = JSON.parse(event.data) as { code?: string; params?: Record<string, string> };
          throw new ChatError(toErrorCode(payload.code), payload.params ?? {});
        }
      }
    }
  } catch (err) {
    if (err instanceof ChatError) throw err;
    if (signal.aborted) return 'aborted';
    throw new ChatError('network');
  } finally {
    signal.removeEventListener('abort', onAbort);
    if (!finished) reader.cancel().catch(() => undefined);
  }

  if (signal.aborted) return 'aborted';
  throw new ChatError('stream_broken');
}

function toErrorCode(code: string | undefined): ChatErrorCode {
  switch (code) {
    case 'model_not_found':
    case 'ollama_unavailable':
    case 'ollama_error':
    case 'timeout':
      return code;
    default:
      return 'server_error';
  }
}
