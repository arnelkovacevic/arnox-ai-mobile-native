// Anthropic (Claude) klijent, preko zvaničnog SDK-a. VAŽNO: razgovor i rezultati alata ODLAZE van računara,
// na Anthropic. API ključ se šalje samo u zaglavlju zahtjeva ka Anthropic-u; nikad se ne loguje.
// Model u aplikaciji nosi prefiks "anthropic:" (npr. "anthropic:claude-opus-5-5").
import Anthropic from '@anthropic-ai/sdk';
import type { OllamaChatChunk, OllamaChatRequest, OllamaMessage, OllamaToolCall } from './ollama.js';
import { CloudHttpError, imageMime, upstreamModel, type CloudClient, type FetchLike } from './openrouter.js';

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
// Gornja granica dužine odgovora. Claude u nju računa i razmišljanje, pa je veća nego za lokalne modele.
export const ANTHROPIC_MAX_TOKENS = 16_000;
export const ANTHROPIC_REFUSAL_TEXT = 'Claude je odbio da odgovori na ovaj zahtjev.';

type Block = Anthropic.Beta.BetaContentBlockParam;
type Message = Anthropic.Beta.BetaMessageParam;

// Sadržaj koji je model vratio (uključujući razmišljanje) putuje uz prvi poziv alata i vraća se neizmijenjen.
function replayBlocks(extra: unknown): Block[] | null {
  const blocks = (extra as { anthropic?: unknown } | undefined)?.anthropic;
  return Array.isArray(blocks) ? (blocks as Block[]) : null;
}

// Poruke u Anthropic oblik: sistemske upute idu u "system", rezultati svih alata jednog koraka u jednu
// korisničku poruku. Svaki tool_use mora dobiti rezultat, inače API vraća 400.
export function toAnthropicMessages(messages: OllamaMessage[]): { system: string; messages: Message[] } {
  const system: string[] = [];
  const out: Message[] = [];
  let pending: string[] = [];
  let results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
  let seq = 0;

  function flush(): void {
    for (const id of pending) results.push({ type: 'tool_result', tool_use_id: id, content: 'Alat nije izvršen.', is_error: true });
    pending = [];
    if (results.length > 0) out.push({ role: 'user', content: results });
    results = [];
  }

  for (const m of messages) {
    if (m.role === 'system') {
      system.push(m.content);
      continue;
    }
    if (m.role === 'tool') {
      const id = pending.shift();
      if (id) results.push({ type: 'tool_result', tool_use_id: id, content: m.content });
      continue;
    }
    flush();
    if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
      let content = replayBlocks(m.tool_calls[0].extra_content);
      if (!content) {
        // Poziv koji nije napravio model (npr. zadata web pretraga).
        content = m.content.trim() === '' ? [] : [{ type: 'text', text: m.content }];
        for (const c of m.tool_calls) {
          seq += 1;
          content.push({ type: 'tool_use', id: `toolu_app_${seq}`, name: c.function.name, input: c.function.arguments ?? {} });
        }
      }
      pending = content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : []));
      out.push({ role: 'assistant', content });
      continue;
    }
    if (m.role === 'user' && m.images && m.images.length > 0) {
      const images: Anthropic.Beta.BetaImageBlockParam[] = m.images.map((data) => ({
        type: 'image',
        source: { type: 'base64', media_type: imageMime(data), data },
      }));
      const text: Anthropic.Beta.BetaTextBlockParam[] = m.content.trim() === '' ? [] : [{ type: 'text', text: m.content }];
      out.push({ role: 'user', content: [...images, ...text] });
      continue;
    }
    // Prazne poruke (npr. prekinut odgovor) API ne prima.
    if (m.content.trim() === '') continue;
    out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
  }
  flush();
  return { system: system.join('\n\n'), messages: out };
}

// Alati iz OpenAI oblika u Anthropic oblik.
export function toAnthropicTools(tools: unknown[]): Anthropic.Beta.BetaTool[] {
  return tools.map((t) => {
    const fn = (t as { function: { name: string; description?: string; parameters?: Record<string, unknown> } }).function;
    return {
      name: fn.name,
      description: fn.description ?? '',
      input_schema: { ...(fn.parameters ?? {}), type: 'object' } as Anthropic.Beta.BetaTool.InputSchema,
    };
  });
}

// Server-side zamjenski model kad sigurnosni filter odbije zahtjev (samo modeli koji to podržavaju).
export function supportsFallbacks(model: string): boolean {
  return ['claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2'].some((p) => model.startsWith(p));
}

function asCloudError(err: unknown): unknown {
  if (!(err instanceof Anthropic.APIError) || typeof err.status !== 'number') return err;
  // Prazan račun dolazi kao 400 sa porukom o kreditu: dalje se vodi kao 402.
  return new CloudHttpError(err.status === 400 && err.message.includes('credit balance') ? 402 : err.status);
}

export function createAnthropicClient(opts: { apiKey: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('ANTHROPIC_API_KEY nije postavljen.');
  // Adresa i ključ su izričiti, da SDK ne uzme ANTHROPIC_BASE_URL ili ANTHROPIC_AUTH_TOKEN iz okruženja.
  const sdk = new Anthropic({
    apiKey: key,
    authToken: null,
    baseURL: ANTHROPIC_BASE_URL,
    logLevel: 'off',
    ...(opts.fetchImpl ? { fetch: opts.fetchImpl as typeof fetch, maxRetries: 0 } : {}),
  });
  const timeoutMs = opts.timeoutMs ?? 300_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const model = upstreamModel(body.model);
      const { system, messages } = toAnthropicMessages(body.messages);
      // "temperature" se ne šalje: aktuelni API ga odbija.
      const params: Anthropic.Beta.MessageCreateParams = {
        model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        messages,
        ...(system !== '' ? { system } : {}),
        ...(Array.isArray(body.tools) && body.tools.length > 0 ? { tools: toAnthropicTools(body.tools) } : {}),
        ...(supportsFallbacks(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      };
      const stream = sdk.beta.messages.stream(params, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) });
      const events = stream[Symbol.asyncIterator]();
      // Prvi događaj se čeka ovdje, da greška (ključ, limit) izađe prije nego što tok krene.
      let first: IteratorResult<Anthropic.Beta.BetaRawMessageStreamEvent>;
      try {
        first = await events.next();
      } catch (err) {
        throw asCloudError(err);
      }

      async function* chunks(): AsyncGenerator<OllamaChatChunk> {
        let finished = false;
        try {
          for (let next = first; !next.done; next = await events.next()) {
            const event = next.value;
            if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
              yield { message: { content: event.delta.text } };
            }
          }
          const final = await stream.finalMessage();
          finished = true;
          if (final.stop_reason === 'refusal') {
            yield { message: { content: ANTHROPIC_REFUSAL_TEXT }, done: true, done_reason: 'refusal' };
            return;
          }
          // Pozivi alata važe samo kad je model stao zbog njih (presječen poziv se ne izvršava).
          const calls: OllamaToolCall[] =
            final.stop_reason === 'tool_use'
              ? final.content.flatMap((b) =>
                  b.type === 'tool_use' ? [{ function: { name: b.name, arguments: b.input as Record<string, unknown> } }] : []
                )
              : [];
          if (calls.length > 0) calls[0].extra_content = { anthropic: final.content };
          yield {
            ...(calls.length > 0 ? { message: { tool_calls: calls } } : {}),
            done: true,
            done_reason: calls.length > 0 ? 'tool_calls' : final.stop_reason === 'max_tokens' ? 'length' : 'stop',
            prompt_eval_count: final.usage.input_tokens,
            eval_count: final.usage.output_tokens,
          };
        } catch (err) {
          throw asCloudError(err);
        } finally {
          if (!finished) stream.abort();
        }
      }
      return chunks();
    },
  };
}
