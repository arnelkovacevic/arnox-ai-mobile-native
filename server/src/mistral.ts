// Mistral klijent (cloud modeli), Chat Completions. VAŽNO: razgovor i rezultati alata ODLAZE van računara,
// na Mistral. API ključ se šalje samo u zaglavlju zahtjeva; nikad se ne loguje.
// Model u aplikaciji nosi prefiks "mistral:".
import type { OllamaChatRequest, OllamaMessage } from './ollama.js';
import { CloudHttpError, parseSse, toOpenAiMessages, upstreamModel, type CloudClient, type FetchLike } from './openrouter.js';

export const MISTRAL_BASE_URL = 'https://api.mistral.ai/v1';
// U granicu ulazi i razmišljanje modela.
export const MISTRAL_MAX_TOKENS = 8_000;

// Nivo razmišljanja po modelu: Small i Medium ga mogu isključiti, Large ima najmanje "low".
export function mistralEffort(model: string): 'none' | 'low' | null {
  if (/^mistral-(small|medium)/.test(model)) return 'none';
  return model.startsWith('mistral-large') ? 'low' : null;
}

interface MistralMessage {
  role: string;
  content: unknown;
  name?: string;
  tool_call_id?: string;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
}

// Sistemske upute u jednu na početku; id poziva alata mora imati tačno 9 slova i cifara; rezultat alata
// nosi ime alata; razmišljanje uz poziv alata se vraća kao dio sadržaja.
export function toMistralMessages(messages: OllamaMessage[]): MistralMessage[] {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content);
  const ids = new Map<string, { id: string; name: string }>();
  let seq = 0;
  const idFor = (old: string) => ids.get(old)?.id ?? `call${String(++seq).padStart(5, '0')}`;
  const rest: MistralMessage[] = toOpenAiMessages(messages.filter((m) => m.role !== 'system')).map((m) => {
    if (m.tool_calls) {
      const extra = m.tool_calls[0]?.extra_content as { reasoning_content?: unknown } | undefined;
      const thinking = typeof extra?.reasoning_content === 'string' ? extra.reasoning_content : '';
      const tool_calls = m.tool_calls.map(({ extra_content: _extra, ...call }) => {
        const id = idFor(call.id);
        ids.set(call.id, { id, name: call.function.name });
        return { ...call, id };
      });
      const content =
        thinking === ''
          ? (m.content ?? '')
          : [{ type: 'thinking', thinking: [{ type: 'text', text: thinking }] }, ...(m.content ? [{ type: 'text', text: m.content }] : [])];
      return { role: m.role, content, tool_calls };
    }
    if (m.role === 'tool' && m.tool_call_id) {
      const call = ids.get(m.tool_call_id);
      return { role: 'tool', content: m.content, tool_call_id: call?.id ?? idFor(m.tool_call_id), ...(call ? { name: call.name } : {}) };
    }
    // Mistral za sliku traži adresu kao tekst, ne kao objekat.
    const content = Array.isArray(m.content)
      ? m.content.map((p) => (p.type === 'image_url' ? { type: 'image_url', image_url: p.image_url.url } : p))
      : m.content;
    return { role: m.role, content };
  });
  return system.length > 0 ? [{ role: 'system', content: system.join('\n\n') }, ...rest] : rest;
}

export function createMistralClient(opts: { apiKey: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('MISTRAL_API_KEY nije postavljen.');
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 120_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const model = upstreamModel(body.model);
      const effort = mistralEffort(model);
      const payload: Record<string, unknown> = {
        model,
        messages: toMistralMessages(body.messages),
        stream: true,
        max_tokens: MISTRAL_MAX_TOKENS,
        ...(effort ? { reasoning_effort: effort } : {}),
      };
      if (body.options?.temperature !== undefined) payload.temperature = body.options.temperature;
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = body.tools;

      const res = await fetchImpl(`${MISTRAL_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!res.ok) throw new CloudHttpError(res.status);
      if (!res.body) throw new Error('Mistral nije vratio tok.');
      return parseSse(res.body as ReadableStream<Uint8Array>, { keepReasoning: true });
    },
  };
}
