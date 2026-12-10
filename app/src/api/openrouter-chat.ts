// Direktni chat sa telefona na OpenRouter (bez servera). Ključ iz sigurnog spremišta telefona ide SAMO
// u zaglavlju zahtjeva ka openrouter.ai. Alati nisu uključeni u ovom režimu (svjesna odluka).
// Koristi expo/fetch zbog čitanja tijela odgovora (streaming), kao i chat sa serverom.
import { fetch as expoFetch } from 'expo/fetch';
import type { ChatTurn } from './chat';
import { OPENROUTER_BASE } from './openrouter-models';

export class OpenRouterChatError extends Error {
  constructor(
    public readonly code: 'unauthorized' | 'rate_limited' | 'model_not_found' | 'network' | 'server_error' | 'stream_broken',
    public readonly status: number | null = null
  ) {
    super(code);
    this.name = 'OpenRouterChatError';
  }
}

// Ime modela na OpenRouteru ako je model cloud ("openrouter:<id>"), inače null (lokalni model).
export function cloudUpstream(name: string): string | null {
  return name.startsWith('openrouter:') ? name.slice('openrouter:'.length) : null;
}

// Tijelo zahtjeva u OpenAI obliku. Samo tekst poruka (bez slika i alata).
export function buildOpenRouterBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  return {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    stream: true,
  };
}

export type OpenRouterEvent = { token: string } | { done: true } | { error: string } | null;

// Jedan SSE red od OpenRoutera u događaj za aplikaciju. Ostali redovi se ignorišu.
export function parseOpenRouterLine(line: string): OpenRouterEvent {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (payload === '') return null;
  if (payload === '[DONE]') return { done: true };
  let obj: { error?: { message?: unknown }; choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[] };
  try {
    obj = JSON.parse(payload) as typeof obj;
  } catch {
    return { error: 'Neispravan odgovor od OpenRoutera.' };
  }
  if (obj.error) {
    return { error: typeof obj.error.message === 'string' ? obj.error.message : 'Greška kod OpenRoutera.' };
  }
  const choice = obj.choices?.[0];
  if (typeof choice?.finish_reason === 'string') return { done: true };
  const content = typeof choice?.delta?.content === 'string' ? choice.delta.content : '';
  return content === '' ? null : { token: content };
}

function statusToCode(status: number): OpenRouterChatError['code'] {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'rate_limited';
  if (status === 404) return 'model_not_found';
  return 'server_error';
}

// Šalje zahtjev i poziva onToken za svaki dio teksta. Resolve kad stigne kraj toka.
export async function streamOpenRouter(opts: {
  apiKey: string;
  model: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  onToken: (text: string) => void;
}): Promise<'done' | 'aborted'> {
  let res: Response;
  try {
    res = await expoFetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey.trim()}` },
      body: JSON.stringify(buildOpenRouterBody(opts.model, opts.messages)),
      signal: opts.signal,
    });
  } catch {
    if (opts.signal.aborted) return 'aborted';
    throw new OpenRouterChatError('network');
  }
  if (!res.ok) throw new OpenRouterChatError(statusToCode(res.status), res.status);
  if (!res.body) throw new OpenRouterChatError('stream_broken');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        const ev = parseOpenRouterLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        if (ev && 'token' in ev) opts.onToken(ev.token);
        if (ev && 'error' in ev) throw new OpenRouterChatError('server_error');
        if (ev && 'done' in ev) return 'done';
        nl = buffer.indexOf('\n');
      }
    }
    return 'done';
  } catch (err) {
    if (err instanceof OpenRouterChatError) throw err;
    if (opts.signal.aborted) return 'aborted';
    throw new OpenRouterChatError('stream_broken');
  }
}
