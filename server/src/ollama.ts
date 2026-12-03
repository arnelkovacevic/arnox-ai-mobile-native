// Klijent za Ollamu. Dozvoljena je SAMO adresa na loopback-u (127.0.0.1 ili localhost).
export const OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

export interface OllamaModelInfo {
  name: string;
  parameter_size?: string;
  quantization_level?: string;
}

// Jedan NDJSON red iz /api/chat (stream). Sadržaj se prosljeđuje klijentu, nikad se ne loguje.
export interface OllamaToolCall {
  function: { name: string; arguments: unknown };
}

export interface OllamaChatChunk {
  message?: { content?: string; thinking?: string; tool_calls?: OllamaToolCall[] };
  done?: boolean;
  error?: string;
  total_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
  load_duration?: number;
  prompt_eval_duration?: number;
  done_reason?: string;
}

export interface OllamaMessage {
  role: string;
  content: string;
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
  // Slike uz poruku (base64, bez data-URL prefiksa). Samo za modele sa vision podrškom.
  images?: string[];
}

export interface OllamaChatRequest {
  model: string;
  messages: OllamaMessage[];
  options?: { temperature?: number; num_ctx?: number; num_predict?: number };
  think?: boolean;
  tools?: unknown[];
}

export class OllamaHttpError extends Error {
  constructor(public readonly status: number) {
    super(`Ollama je vratila status ${status}`);
    this.name = 'OllamaHttpError';
  }
}

export interface OllamaClient {
  version(): Promise<string>;
  listModels(): Promise<OllamaModelInfo[]>;
  capabilities(model: string): Promise<string[]>;
  // Vraća niz NDJSON chunkova. Prekid se radi preko signal-a.
  chatStream(body: OllamaChatRequest, signal: AbortSignal): Promise<AsyncGenerator<OllamaChatChunk>>;
}

type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

function assertLoopback(baseUrl: string): void {
  const url = new URL(baseUrl);
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    throw new Error('Ollama se smije koristiti samo preko loopback adrese (127.0.0.1).');
  }
}

// Parsira NDJSON tok (red po red), podnosi redove razdvojene u različitim chunkovima.
export async function* parseNdjson(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChatChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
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
        if (line) yield JSON.parse(line) as OllamaChatChunk;
        nl = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail) yield JSON.parse(tail) as OllamaChatChunk;
    finished = true;
  } finally {
    // Ako potrošnja nije završena (npr. klijent je prekinuo), zatvori tok prema Ollami.
    if (!finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

// Sposobnosti modela se ne mijenjaju često: keš od 10 minuta. Neuspjeli zahtjevi se ne keširaju.
export const CAPABILITIES_TTL_MS = 10 * 60_000;

export function createOllamaClient(
  baseUrl: string = OLLAMA_BASE_URL,
  timeoutMs = 5000,
  fetchImpl: FetchLike = fetch
): OllamaClient {
  assertLoopback(baseUrl);
  const base = baseUrl.replace(/\/+$/, '');
  const capsCache = new Map<string, { value: string[]; expiresAt: number }>();

  async function request(path: string, init?: RequestInit): Promise<unknown> {
    const res = await fetchImpl(`${base}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new OllamaHttpError(res.status);
    return res.json();
  }

  return {
    async version() {
      const data = (await request('/api/version')) as { version?: unknown };
      if (typeof data.version !== 'string') throw new Error('Neočekivan odgovor za /api/version');
      return data.version;
    },

    async listModels() {
      const data = (await request('/api/tags')) as { models?: unknown };
      if (!Array.isArray(data.models)) throw new Error('Neočekivan odgovor za /api/tags');
      return data.models.map((m: { name?: unknown; details?: Record<string, unknown> }) => ({
        name: String(m.name ?? ''),
        parameter_size:
          typeof m.details?.parameter_size === 'string' ? m.details.parameter_size : undefined,
        quantization_level:
          typeof m.details?.quantization_level === 'string' ? m.details.quantization_level : undefined,
      }));
    },

    async capabilities(model: string) {
      const hit = capsCache.get(model);
      if (hit && hit.expiresAt > Date.now()) return hit.value;
      // Neuspjeh (izuzetak) se propagira i ne ulazi u keš.
      const data = (await request('/api/show', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model }),
      })) as { capabilities?: unknown };
      if (!Array.isArray(data.capabilities)) return [];
      const value = data.capabilities.filter((c): c is string => typeof c === 'string');
      capsCache.set(model, { value, expiresAt: Date.now() + CAPABILITIES_TTL_MS });
      return value;
    },

    async chatStream(body, signal) {
      const res = await fetchImpl(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, stream: true }),
        signal,
      });
      if (!res.ok) throw new OllamaHttpError(res.status);
      if (!res.body) throw new Error('Ollama nije vratila tok.');
      return parseNdjson(res.body as ReadableStream<Uint8Array>);
    },
  };
}
