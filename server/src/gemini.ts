// Google Gemini klijent (cloud modeli), preko OpenAI-kompatibilne adrese. VAŽNO: razgovor i rezultati alata
// ODLAZE van računara, na Google. API ključ se šalje samo u zaglavlju zahtjeva ka Google-u; nikad se ne loguje.
// Model u aplikaciji nosi prefiks "gemini:" (npr. "gemini:gemini-3.8-flash").
import type { OllamaChatRequest, OllamaMessage } from './ollama.js';
import {
  CloudHttpError,
  parseSse,
  toOpenAiMessages,
  upstreamModel,
  validateBaseUrl,
  type CloudClient,
  type FetchLike,
  type OpenAiMessage,
} from './openrouter.js';

export const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
// Dokumentovana zamjenska vrijednost za pozive alata koje nije napravio model (npr. zadata web pretraga).
export const GEMINI_SKIP_SIGNATURE = 'skip_thought_signature_validator';

// Poruke za Gemini: sve sistemske upute spojene u jednu na početku, rezultat alata nosi ime alata,
// a prvi poziv alata u koraku uvijek ima potpis (inače Gemini 3 i 4 vraćaju 400).
export function toGeminiMessages(messages: OllamaMessage[]): (OpenAiMessage & { name?: string })[] {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content);
  const rest: (OpenAiMessage & { name?: string })[] = toOpenAiMessages(messages.filter((m) => m.role !== 'system'));
  const names = new Map<string, string>();
  for (const m of rest) {
    if (m.tool_calls) {
      for (const c of m.tool_calls) names.set(c.id, c.function.name);
      const first = m.tool_calls[0];
      if (first && first.extra_content === undefined) {
        first.extra_content = { google: { thought_signature: GEMINI_SKIP_SIGNATURE } };
      }
    }
    if (m.role === 'tool' && m.tool_call_id) {
      const name = names.get(m.tool_call_id);
      if (name) m.name = name;
    }
  }
  return system.length > 0 ? [{ role: 'system', content: system.join('\n\n') }, ...rest] : rest;
}

// Gemini je strožiji prema šemi alata: niz mora imati "items".
function withItems(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withItems);
  if (schema === null || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) out[k] = withItems(v);
  if (out.type === 'array' && out.items === undefined) out.items = { type: 'string' };
  return out;
}

// Alat bez argumenata ide bez "parameters" (prazan objekat Gemini može odbiti).
export function toGeminiTools(tools: unknown[]): unknown[] {
  return tools.map((t) => {
    const tool = t as { type?: string; function?: { parameters?: { properties?: Record<string, unknown> } } & Record<string, unknown> };
    if (!tool.function) return t;
    const { parameters, ...fn } = tool.function;
    const empty = !parameters?.properties || Object.keys(parameters.properties).length === 0;
    return { ...tool, function: empty ? fn : { ...fn, parameters: withItems(parameters) } };
  });
}

export function createGeminiClient(opts: { apiKey: string; baseUrl?: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('GEMINI_API_KEY nije postavljen.');
  const base = validateBaseUrl(opts.baseUrl ?? GEMINI_DEFAULT_BASE_URL);
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 120_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const payload: Record<string, unknown> = {
        model: upstreamModel(body.model),
        messages: toGeminiMessages(body.messages),
        stream: true,
      };
      if (body.options?.temperature !== undefined) payload.temperature = body.options.temperature;
      if (body.options?.num_predict !== undefined) payload.max_tokens = body.options.num_predict;
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = toGeminiTools(body.tools);

      const combined = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: combined,
      });
      if (!res.ok) {
        // Google za neispravan ključ vraća 400: dalje se vodi kao 401.
        const badKey = res.status === 400 && (await res.text().catch(() => '')).includes('API key');
        throw new CloudHttpError(badKey ? 401 : res.status);
      }
      if (!res.body) throw new Error('Gemini nije vratio tok.');
      return parseSse(res.body as ReadableStream<Uint8Array>);
    },
  };
}
