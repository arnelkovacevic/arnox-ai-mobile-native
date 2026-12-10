// OpenRouter klijent (cloud modeli). VAŽNO: razgovor i rezultati alata ODLAZE van računara, na OpenRouter.
// Cloud modeli dobijaju iste alate kao lokalni (svjesna odluka). API ključ se šalje samo u zaglavlju
// zahtjeva ka OpenRouteru. Nikad se ne loguje ni ne vraća klijentu.
// Model u aplikaciji nosi prefiks "openrouter:" (npr. "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free").
import type { OllamaChatChunk, OllamaChatRequest, OllamaMessage, OllamaToolCall } from './ollama.js';

export const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const CLOUD_PREFIX = 'openrouter:';

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

// Greška odgovora OpenRoutera. Poruka je generička (bez teksta odgovora i bez ključa).
export class CloudHttpError extends Error {
  constructor(public readonly status: number) {
    super(`OpenRouter je vratio status ${status}`);
    this.name = 'CloudHttpError';
  }
}

// Zahtjev koji cloud model ne može da obradi (trenutno: slike). Vraća se klijentu kao jasna poruka.
export class CloudUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudUnsupportedError';
  }
}

export function cloudModelId(model: string): string {
  return CLOUD_PREFIX + model;
}

export function isCloudModel(id: string): boolean {
  return id.startsWith(CLOUD_PREFIX);
}

// Ime modela kako ga prima OpenRouter (bez prefiksa aplikacije).
export function upstreamModel(id: string): string {
  return id.startsWith(CLOUD_PREFIX) ? id.slice(CLOUD_PREFIX.length) : id;
}

// Stavke iz OPENROUTER_MODELS (zarezom odvojeno). Stavka je "id" ili "id=Ime za prikaz".
// Prazni razmaci i prazne stavke se preskaču.
function parseEntries(raw: string | undefined): { id: string; label: string | null }[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
    .map((s) => {
      const eq = s.indexOf('=');
      if (eq < 0) return { id: s, label: null };
      const label = s.slice(eq + 1).trim();
      return { id: s.slice(0, eq).trim(), label: label === '' ? null : label };
    })
    .filter((e) => e.id !== '');
}

// Samo ID-jevi modela (bez imena za prikaz).
export function parseModelList(raw: string | undefined): string[] {
  return parseEntries(raw).map((e) => e.id);
}

// Ime za prikaz po ID-u modela (samo stavke koje ga imaju).
export function parseModelLabels(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of parseEntries(raw)) if (e.label) out[e.id] = e.label;
  return out;
}

// Adresa mora biti https. Vraća normalizovanu adresu bez završnog "/".
export function validateBaseUrl(raw: string): string {
  const url = new URL(raw.trim());
  if (url.protocol !== 'https:') {
    throw new Error('OPENROUTER_BASE_URL mora biti https adresa.');
  }
  return url.toString().replace(/\/+$/, '');
}

// Stanje jednog SSE toka: pozivi alata se sastavljaju iz delta fragmenata po indeksu.
export interface SseState {
  calls: Map<number, { name: string; args: string }>;
}

export function newSseState(): SseState {
  return { calls: new Map() };
}

// Argumenti poziva dolaze kao JSON string. Neispravan ili nepotpun JSON postaje prazan objekat.
function parseArgs(raw: string): Record<string, unknown> {
  if (raw.trim() === '') return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// Završni chunk: spojeni pozivi alata (ako ih ima) i oznaka kraja.
function finishChunk(state: SseState, finish: string, content: string): OllamaChatChunk {
  const toolCalls: OllamaToolCall[] = [...state.calls.values()]
    .filter((c) => c.name !== '')
    .map((c) => ({ function: { name: c.name, arguments: parseArgs(c.args) } }));
  state.calls.clear();
  const message: { content?: string; tool_calls?: OllamaToolCall[] } = {};
  if (content !== '') message.content = content;
  if (toolCalls.length > 0) message.tool_calls = toolCalls;
  return {
    message: Object.keys(message).length > 0 ? message : undefined,
    done: true,
    done_reason: finish === 'tool_calls' || toolCalls.length > 0 ? 'tool_calls' : finish,
  };
}

// Jedan SSE red (OpenAI format) u chunk oblika koji koristi ostatak servera. null = red se ignoriše.
export function sseLineToChunk(line: string, state: SseState = newSseState()): OllamaChatChunk | null {
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  if (payload === '') return null;
  if (payload === '[DONE]') return finishChunk(state, 'stop', '');
  let obj: {
    error?: { message?: unknown };
    choices?: {
      delta?: { content?: unknown; tool_calls?: { index?: unknown; function?: { name?: unknown; arguments?: unknown } }[] };
      finish_reason?: unknown;
    }[];
  };
  try {
    obj = JSON.parse(payload) as typeof obj;
  } catch {
    return { error: 'Neispravan odgovor od OpenRoutera.' };
  }
  if (obj.error) {
    const msg = typeof obj.error.message === 'string' ? obj.error.message : 'Greška kod OpenRoutera.';
    return { error: msg };
  }
  const choice = obj.choices?.[0];
  const content = typeof choice?.delta?.content === 'string' ? choice.delta.content : '';
  // Fragmenti poziva alata: ime dolazi u prvom fragmentu, argumenti se nadovezuju.
  for (const tc of choice?.delta?.tool_calls ?? []) {
    const idx = typeof tc.index === 'number' ? tc.index : 0;
    const acc = state.calls.get(idx) ?? { name: '', args: '' };
    if (typeof tc.function?.name === 'string' && acc.name === '') acc.name = tc.function.name;
    if (typeof tc.function?.arguments === 'string') acc.args += tc.function.arguments;
    state.calls.set(idx, acc);
  }
  const finish = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;
  if (finish !== null) return finishChunk(state, finish, content);
  if (content === '') return null;
  return { message: { content } };
}

// Parsira SSE tok red po red, podnosi redove razdvojene u različitim chunkovima.
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChatChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const state = newSseState();
  let buffer = '';
  let finished = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        const chunk = sseLineToChunk(line, state);
        if (chunk) {
          yield chunk;
          if (chunk.done) {
            finished = true;
            return;
          }
        }
        nl = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    const chunk = sseLineToChunk(buffer.trim(), state);
    if (chunk) yield chunk;
    finished = true;
  } finally {
    if (!finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface OpenAiMessage {
  role: string;
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

// Pretvara poruke u OpenAI oblik. Poziv alata dobija id, a rezultat (poruka "tool") se vezuje za
// sljedeći neiskorišteni id iz prethodnog poziva, redom. Slike se i dalje odbijaju.
export function toOpenAiMessages(messages: OllamaMessage[]): OpenAiMessage[] {
  const out: OpenAiMessage[] = [];
  let pending: string[] = [];
  let seq = 0;
  for (const m of messages) {
    if (m.images && m.images.length > 0) {
      throw new CloudUnsupportedError('Cloud model trenutno ne prima slike. Izaberi lokalni model.');
    }
    if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
      pending = [];
      const tool_calls: OpenAiToolCall[] = m.tool_calls.map((c) => {
        seq += 1;
        const id = `call_${seq}`;
        pending.push(id);
        return {
          id,
          type: 'function',
          function: { name: c.function.name, arguments: JSON.stringify(c.function.arguments ?? {}) },
        };
      });
      out.push({ role: 'assistant', content: m.content === '' ? null : m.content, tool_calls });
      continue;
    }
    if (m.role === 'tool') {
      seq += 1;
      const id = pending.shift() ?? `call_orphan_${seq}`;
      out.push({ role: 'tool', content: m.content, tool_call_id: id });
      continue;
    }
    pending = [];
    out.push({ role: m.role, content: m.content });
  }
  return out;
}

export interface CloudClient {
  chatStream(body: OllamaChatRequest, signal: AbortSignal): Promise<AsyncGenerator<OllamaChatChunk>>;
}

export function createOpenRouterClient(opts: {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('OPENROUTER_API_KEY nije postavljen.');
  const base = validateBaseUrl(opts.baseUrl ?? OPENROUTER_DEFAULT_BASE_URL);
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 120_000;

  return {
    async chatStream(body, signal) {
      const payload: Record<string, unknown> = {
        model: upstreamModel(body.model),
        messages: toOpenAiMessages(body.messages),
        stream: true,
      };
      if (body.options?.temperature !== undefined) payload.temperature = body.options.temperature;
      if (body.options?.num_predict !== undefined) payload.max_tokens = body.options.num_predict;
      // Alati su već u OpenAI obliku ({type:"function", function:{name, description, parameters}}).
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = body.tools;

      const combined = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(payload),
        signal: combined,
      });
      if (!res.ok) throw new CloudHttpError(res.status);
      if (!res.body) throw new Error('OpenRouter nije vratio tok.');
      return parseSse(res.body as ReadableStream<Uint8Array>);
    },
  };
}
