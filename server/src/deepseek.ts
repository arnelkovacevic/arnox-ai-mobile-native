// DeepSeek klijent (cloud modeli), Chat Completions u OpenAI obliku. VAŽNO: razgovor i rezultati alata
// ODLAZE van računara, na DeepSeek. API ključ se šalje samo u zaglavlju zahtjeva; nikad se ne loguje.
// Model u aplikaciji nosi prefiks "deepseek:".
import type { OllamaChatRequest } from './ollama.js';
import { CloudHttpError, parseSse, toOpenAiMessages, upstreamModel, type CloudClient, type FetchLike } from './openrouter.js';

export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEEPSEEK_MAX_TOKENS = 8_000;

export function createDeepSeekClient(opts: { apiKey: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('DEEPSEEK_API_KEY nije postavljen.');
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 120_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const payload: Record<string, unknown> = {
        model: upstreamModel(body.model),
        messages: toOpenAiMessages(body.messages),
        stream: true,
        max_tokens: DEEPSEEK_MAX_TOKENS,
        // Uz razmišljanje i alate DeepSeek traži da se vraća i tok razmišljanja svih ranijih koraka (inače 400),
        // a istorija u aplikaciji ga ne čuva. Zato je razmišljanje isključeno.
        thinking: { type: 'disabled' },
      };
      if (body.options?.temperature !== undefined) payload.temperature = body.options.temperature;
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = body.tools;

      const res = await fetchImpl(`${DEEPSEEK_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      // Prazan račun je 402 i dalje se prikazuje kao "nema kredita".
      if (!res.ok) throw new CloudHttpError(res.status);
      if (!res.body) throw new Error('DeepSeek nije vratio tok.');
      return parseSse(res.body as ReadableStream<Uint8Array>);
    },
  };
}
