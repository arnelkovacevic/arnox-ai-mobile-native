// OpenAI (GPT) klijent, preko Responses API-ja: noviji GPT modeli ne podržavaju alate preko Chat Completions.
// VAŽNO: razgovor i rezultati alata ODLAZE van računara, na OpenAI. API ključ se šalje samo u zaglavlju
// zahtjeva ka OpenAI-ju; nikad se ne loguje. Model u aplikaciji nosi prefiks "openai:".
import type { OllamaChatChunk, OllamaChatRequest, OllamaMessage, OllamaToolCall } from './ollama.js';
import { CloudHttpError, imageDataUrl, upstreamModel, type CloudClient, type FetchLike } from './openrouter.js';

export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
// Gornja granica dužine odgovora; u nju ulazi i razmišljanje modela.
export const OPENAI_MAX_TOKENS = 16_000;

type Item = Record<string, unknown>;

// Izlaz modela (razmišljanje i pozivi alata) putuje uz prvi poziv alata i vraća se neizmijenjen.
function replayItems(extra: unknown): Item[] | null {
  const items = (extra as { openai?: unknown } | undefined)?.openai;
  return Array.isArray(items) ? (items as Item[]) : null;
}

// Poruke u Responses oblik: sistemske upute idu u "instructions". Svaki function_call mora dobiti rezultat.
export function toResponsesInput(messages: OllamaMessage[]): { instructions: string; input: Item[] } {
  const system: string[] = [];
  const input: Item[] = [];
  let pending: string[] = [];
  let seq = 0;

  function flush(): void {
    for (const call_id of pending) input.push({ type: 'function_call_output', call_id, output: 'Alat nije izvršen.' });
    pending = [];
  }

  for (const m of messages) {
    if (m.role === 'system') {
      system.push(m.content);
      continue;
    }
    if (m.role === 'tool') {
      const call_id = pending.shift();
      if (call_id) input.push({ type: 'function_call_output', call_id, output: m.content });
      continue;
    }
    flush();
    if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
      let items = replayItems(m.tool_calls[0].extra_content);
      if (!items) {
        // Poziv koji nije napravio model (npr. zadata web pretraga).
        items = m.content.trim() === '' ? [] : [{ role: 'assistant', content: m.content }];
        for (const c of m.tool_calls) {
          seq += 1;
          items.push({ type: 'function_call', call_id: `call_app_${seq}`, name: c.function.name, arguments: JSON.stringify(c.function.arguments ?? {}) });
        }
      }
      pending = items.flatMap((i) => (i.type === 'function_call' ? [String(i.call_id)] : []));
      input.push(...items);
      continue;
    }
    if (m.role === 'user' && m.images && m.images.length > 0) {
      const text: Item[] = m.content.trim() === '' ? [] : [{ type: 'input_text', text: m.content }];
      const images: Item[] = m.images.map((img) => ({ type: 'input_image', image_url: imageDataUrl(img), detail: 'auto' }));
      input.push({ role: 'user', content: [...text, ...images] });
      continue;
    }
    if (m.content.trim() === '') continue;
    input.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
  }
  flush();
  return { instructions: system.join('\n\n'), input };
}

// Alati iz Chat oblika u Responses oblik. "strict" je isključen jer šeme imaju neobavezna polja.
export function toResponsesTools(tools: unknown[]): Item[] {
  return tools.map((t) => {
    const fn = (t as { function: { name: string; description?: string; parameters?: Record<string, unknown> } }).function;
    return {
      type: 'function',
      name: fn.name,
      description: fn.description ?? '',
      parameters: fn.parameters ?? { type: 'object', properties: {} },
      strict: false,
    };
  });
}

function parseArgs(raw: unknown): Record<string, unknown> {
  try {
    const v = JSON.parse(String(raw)) as unknown;
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface ResponseEvent {
  type?: string;
  delta?: unknown;
  item?: Item;
  response?: {
    output?: Item[];
    usage?: { input_tokens?: number; output_tokens?: number };
    incomplete_details?: { reason?: string };
  };
}

export async function* parseResponses(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChatChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const items: Item[] = [];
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
        nl = buffer.indexOf('\n');
        if (!line.startsWith('data:')) continue;
        let ev: ResponseEvent;
        try {
          ev = JSON.parse(line.slice(5).trim()) as ResponseEvent;
        } catch {
          continue;
        }
        if ((ev.type === 'response.output_text.delta' || ev.type === 'response.refusal.delta') && typeof ev.delta === 'string') {
          yield { message: { content: ev.delta } };
        } else if (ev.type === 'response.output_item.done' && ev.item) {
          items.push(ev.item);
        } else if (ev.type === 'error' || ev.type === 'response.failed') {
          yield { error: 'Greška kod OpenAI-ja.' };
          return;
        } else if (ev.type === 'response.completed' || ev.type === 'response.incomplete') {
          const output = ev.response?.output && ev.response.output.length > 0 ? ev.response.output : items;
          // Presječen odgovor: pozivi alata se ne izvršavaju.
          const calls: OllamaToolCall[] =
            ev.type === 'response.completed'
              ? output.flatMap((i) => (i.type === 'function_call' ? [{ function: { name: String(i.name), arguments: parseArgs(i.arguments) } }] : []))
              : [];
          if (calls.length > 0) calls[0].extra_content = { openai: output };
          finished = true;
          yield {
            ...(calls.length > 0 ? { message: { tool_calls: calls } } : {}),
            done: true,
            done_reason: calls.length > 0 ? 'tool_calls' : ev.type === 'response.incomplete' ? 'length' : 'stop',
            prompt_eval_count: ev.response?.usage?.input_tokens,
            eval_count: ev.response?.usage?.output_tokens,
          };
          return;
        }
      }
    }
    // Tok prekinut prije kraja odgovora.
    yield { error: 'OpenAI je prekinuo odgovor.' };
  } finally {
    if (!finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function createOpenAiClient(opts: { apiKey: string; timeoutMs?: number; fetchImpl?: FetchLike }): CloudClient {
  const key = opts.apiKey.trim();
  if (key === '') throw new Error('OPENAI_API_KEY nije postavljen.');
  const fetchImpl: FetchLike = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 300_000;

  return {
    async chatStream(body: OllamaChatRequest, signal) {
      const { instructions, input } = toResponsesInput(body.messages);
      // "temperature" se ne šalje: modeli koji razmišljaju je ne primaju.
      const payload: Record<string, unknown> = {
        model: upstreamModel(body.model),
        input,
        stream: true,
        store: false,
        include: ['reasoning.encrypted_content'],
        max_output_tokens: OPENAI_MAX_TOKENS,
      };
      if (instructions !== '') payload.instructions = instructions;
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = toResponsesTools(body.tools);

      const res = await fetchImpl(`${OPENAI_BASE_URL}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!res.ok) {
        // Prazan račun dolazi kao 429 "insufficient_quota": dalje se vodi kao 402.
        const noCredit = res.status === 429 && (await res.text().catch(() => '')).includes('insufficient_quota');
        throw new CloudHttpError(noCredit ? 402 : res.status);
      }
      if (!res.body) throw new Error('OpenAI nije vratio tok.');
      return parseResponses(res.body as ReadableStream<Uint8Array>);
    },
  };
}
