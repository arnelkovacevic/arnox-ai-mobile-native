// Kimi (Moonshot AI) klijent (cloud modeli), Chat Completions u OpenAI obliku. VAŽNO: razgovor i rezultati
// alata ODLAZE van računara, na Moonshot. API ključ se šalje samo u zaglavlju zahtjeva; nikad se ne loguje.
// Model u aplikaciji nosi prefiks "kimi:". Kimi modeli razmišljaju, a tok razmišljanja se mora vratiti
// uz pozive alata (polje "reasoning_content").
import type { OllamaChatRequest, OllamaMessage } from './ollama.js';
import {
  CloudHttpError,
  parseSse,
  toOpenAiMessages,
  upstreamModel,
  type CloudClient,
  type FetchLike,
  type OpenAiMessage,
} from './openrouter.js';

export const KIMI_BASE_URL = 'https://api.moonshot.ai/v1';
// U granicu ulazi i razmišljanje modela.
export const KIMI_MAX_TOKENS = 16_000;
// Za pozive alata koje nije napravio model (npr. zadata web pretraga) nema toka razmišljanja.
export const KIMI_NO_REASONING = 'Alat je pozvan po zadatom pravilu.';

export function toKimiMessages(messages: OllamaMessage[]): (OpenAiMessage & { reasoning_content?: string })[] {
  return toOpenAiMessages(messages).map((m) => {
    if (!m.tool_calls) return m;
    const extra = m.tool_calls[0]?.extra_content as { reasoning_content?: unknown } | undefined;
    return {
      ...m,
      tool_calls: m.tool_calls.map(({ extra_content: _extra, ...call }) => call),
      reasoning_content: typeof extra?.reasoning_content === 'string' ? extra.reasoning_content : KIMI_NO_REASONING,
    };
  });
}

export function createKimiClient(opts: { apiKey: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('KIMI_API_KEY nije postavljen.');
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 300_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const model = upstreamModel(body.model);
      // "temperature" se ne šalje: Kimi ima fiksnu vrijednost i drugu odbija.
      const payload: Record<string, unknown> = {
        model,
        messages: toKimiMessages(body.messages),
        stream: true,
        max_completion_tokens: KIMI_MAX_TOKENS,
        // K3 zadano razmišlja najjače, što je sporo i skupo.
        ...(model.startsWith('kimi-k3') ? { reasoning_effort: 'low' } : {}),
      };
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = body.tools;

      const res = await fetchImpl(`${KIMI_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!res.ok) {
        // Prazan račun dolazi kao 429 "exceeded_current_quota_error": dalje se vodi kao 402.
        const noCredit = res.status === 429 && (await res.text().catch(() => '')).includes('exceeded_current_quota');
        throw new CloudHttpError(noCredit ? 402 : res.status);
      }
      if (!res.body) throw new Error('Kimi nije vratio tok.');
      return parseSse(res.body as ReadableStream<Uint8Array>, { keepReasoning: true });
    },
  };
}
