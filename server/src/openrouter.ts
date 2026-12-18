// OpenRouter klijent (cloud modeli). VAŽNO: razgovor i rezultati alata ODLAZE van računara, na OpenRouter.
// Cloud modeli dobijaju iste alate kao lokalni (svjesna odluka). API ključ se šalje samo u zaglavlju
// zahtjeva ka OpenRouteru. Nikad se ne loguje ni ne vraća klijentu.
// Model u aplikaciji nosi prefiks "openrouter:" (npr. "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free").
import type { OllamaChatChunk, OllamaChatRequest, OllamaMessage, OllamaToolCall } from './ollama.js';

export const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const CLOUD_PREFIX = 'openrouter:';
export const GEMINI_PREFIX = 'gemini:';
export const ANTHROPIC_PREFIX = 'anthropic:';
export const OPENAI_PREFIX = 'openai:';
export const DEEPSEEK_PREFIX = 'deepseek:';
export const KIMI_PREFIX = 'kimi:';
export const MISTRAL_PREFIX = 'mistral:';

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

// Greška odgovora OpenRoutera. Poruka je generička (bez teksta odgovora i bez ključa).
export class CloudHttpError extends Error {
  constructor(public readonly status: number) {
    super(`OpenRouter je vratio status ${status}`);
    this.name = 'CloudHttpError';
  }
}

export function cloudModelId(model: string): string {
  return CLOUD_PREFIX + model;
}

export function isGeminiModel(id: string): boolean {
  return id.startsWith(GEMINI_PREFIX);
}

export function isAnthropicModel(id: string): boolean {
  return id.startsWith(ANTHROPIC_PREFIX);
}

export function isOpenAiModel(id: string): boolean {
  return id.startsWith(OPENAI_PREFIX);
}

export function isDeepSeekModel(id: string): boolean {
  return id.startsWith(DEEPSEEK_PREFIX);
}

export function isKimiModel(id: string): boolean {
  return id.startsWith(KIMI_PREFIX);
}

export function isMistralModel(id: string): boolean {
  return id.startsWith(MISTRAL_PREFIX);
}

// Svi cloud provajderi (OpenRouter, Gemini, Anthropic, OpenAI, DeepSeek, Kimi i Mistral).
export function isCloudModel(id: string): boolean {
  return id.startsWith(CLOUD_PREFIX) || isGeminiModel(id) || isAnthropicModel(id) || isOpenAiModel(id) || isDeepSeekModel(id) || isKimiModel(id) || isMistralModel(id);
}

// Ime provajdera za poruke o grešci i log.
export function providerName(id: string): string {
  const names: [string, string][] = [
    [GEMINI_PREFIX, 'Google Gemini'],
    [ANTHROPIC_PREFIX, 'Anthropic'],
    [OPENAI_PREFIX, 'OpenAI'],
    [DEEPSEEK_PREFIX, 'DeepSeek'],
    [KIMI_PREFIX, 'Kimi'],
    [MISTRAL_PREFIX, 'Mistral AI'],
  ];
  return names.find(([prefix]) => id.startsWith(prefix))?.[1] ?? 'OpenRouter';
}

// Ime modela kako ga prima provajder (bez prefiksa aplikacije).
export function upstreamModel(id: string): string {
  if (id.startsWith(CLOUD_PREFIX)) return id.slice(CLOUD_PREFIX.length);
  if (isAnthropicModel(id)) return id.slice(ANTHROPIC_PREFIX.length);
  if (isOpenAiModel(id)) return id.slice(OPENAI_PREFIX.length);
  if (isDeepSeekModel(id)) return id.slice(DEEPSEEK_PREFIX.length);
  if (isKimiModel(id)) return id.slice(KIMI_PREFIX.length);
  if (isMistralModel(id)) return id.slice(MISTRAL_PREFIX.length);
  return isGeminiModel(id) ? id.slice(GEMINI_PREFIX.length) : id;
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
  calls: Map<number, { name: string; args: string; extra?: unknown }>;
  // Tok razmišljanja, samo za provajdere koji ga traže nazad uz pozive alata (null = ne skuplja se).
  reasoning: string | null;
}

export function newSseState(opts: { keepReasoning?: boolean } = {}): SseState {
  return { calls: new Map(), reasoning: opts.keepReasoning ? '' : null };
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
    .map((c) => ({
      function: { name: c.name, arguments: parseArgs(c.args) },
      ...(c.extra !== undefined ? { extra_content: c.extra } : {}),
    }));
  state.calls.clear();
  if (state.reasoning !== null && toolCalls.length > 0) toolCalls[0].extra_content = { reasoning_content: state.reasoning };
  const message: { content?: string; tool_calls?: OllamaToolCall[] } = {};
  if (content !== '') message.content = content;
  if (toolCalls.length > 0) message.tool_calls = toolCalls;
  return {
    message: Object.keys(message).length > 0 ? message : undefined,
    done: true,
    done_reason: finish === 'tool_calls' || toolCalls.length > 0 ? 'tool_calls' : finish,
  };
}

// Sadržaj je tekst ili lista dijelova (Mistral): "text" je odgovor, "thinking" razmišljanje.
export function splitContent(content: unknown): { text: string; thinking: string } {
  if (typeof content === 'string') return { text: content, thinking: '' };
  let text = '';
  let thinking = '';
  if (Array.isArray(content)) {
    for (const part of content as { type?: unknown; text?: unknown; thinking?: unknown }[]) {
      if (part.type === 'text' && typeof part.text === 'string') text += part.text;
      if (part.type === 'thinking') thinking += splitContent(part.thinking).text;
    }
  }
  return { text, thinking };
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
      delta?: { content?: unknown; reasoning_content?: unknown; tool_calls?: { index?: unknown; function?: { name?: unknown; arguments?: unknown }; extra_content?: unknown }[] };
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
  const { text: content, thinking } = splitContent(choice?.delta?.content);
  if (state.reasoning !== null) state.reasoning += thinking;
  const reasoning = choice?.delta?.reasoning_content;
  if (state.reasoning !== null && typeof reasoning === 'string') state.reasoning += reasoning;
  // Fragmenti poziva alata: ime dolazi u prvom fragmentu, argumenti se nadovezuju.
  for (const tc of choice?.delta?.tool_calls ?? []) {
    // Bez indeksa (neki Gemini odgovori): novo ime znači novi poziv, inače se nastavlja zadnji.
    const idx =
      typeof tc.index === 'number' ? tc.index : typeof tc.function?.name === 'string' ? state.calls.size : Math.max(0, state.calls.size - 1);
    const acc = state.calls.get(idx) ?? { name: '', args: '' };
    if (typeof tc.function?.name === 'string' && acc.name === '') acc.name = tc.function.name;
    if (typeof tc.function?.arguments === 'string') acc.args += tc.function.arguments;
    if (tc.extra_content !== undefined) acc.extra = tc.extra_content;
    state.calls.set(idx, acc);
  }
  const finish = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;
  if (finish !== null) return finishChunk(state, finish, content);
  if (content === '') return null;
  return { message: { content } };
}

// Parsira SSE tok red po red, podnosi redove razdvojene u različitim chunkovima.
export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  opts: { keepReasoning?: boolean } = {}
): AsyncGenerator<OllamaChatChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const state = newSseState(opts);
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
  extra_content?: unknown;
}

// Slike stižu kao base64 bez prefiksa. Server prima samo JPEG i PNG, pa se tip čita iz početka zapisa.
export function imageMime(base64: string): 'image/jpeg' | 'image/png' {
  return base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
}

export function imageDataUrl(base64: string): string {
  return `data:${imageMime(base64)};base64,${base64}`;
}

export type OpenAiContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface OpenAiMessage {
  role: string;
  content: string | OpenAiContentPart[] | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

// Pretvara poruke u OpenAI oblik. Poziv alata dobija id, a rezultat (poruka "tool") se vezuje za
// sljedeći neiskorišteni id iz prethodnog poziva, redom. Slike idu kao dijelovi sadržaja uz tekst poruke.
export function toOpenAiMessages(messages: OllamaMessage[]): OpenAiMessage[] {
  const out: OpenAiMessage[] = [];
  let pending: string[] = [];
  let seq = 0;
  for (const m of messages) {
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
          ...(c.extra_content !== undefined ? { extra_content: c.extra_content } : {}),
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
    if (m.images && m.images.length > 0) {
      const text: OpenAiContentPart[] = m.content === '' ? [] : [{ type: 'text', text: m.content }];
      const images: OpenAiContentPart[] = m.images.map((img) => ({ type: 'image_url', image_url: { url: imageDataUrl(img) } }));
      out.push({ role: m.role, content: [...text, ...images] });
      continue;
    }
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
