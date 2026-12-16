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
  // Dodatak cloud modela koji se mora vratiti uz isti poziv (Gemini: thought_signature).
  extra_content?: unknown;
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

// Sažetak modela iz /api/show. Namjerno bez template-a, modelfile-a i parametara (mogu sadržavati system prompt).
export interface OllamaModelDetails {
  family: string | null;
  parameter_size: string | null;
  quantization_level: string | null;
  context_length: number | null;
  capabilities: string[];
}

export interface OllamaClient {
  version(): Promise<string>;
  listModels(): Promise<OllamaModelInfo[]>;
  capabilities(model: string): Promise<string[]>;
  details(model: string): Promise<OllamaModelDetails>;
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

// Podaci o modelu (/api/show) se ne mijenjaju često: keš od 10 minuta. Neuspjeli zahtjevi se ne keširaju.
export const CAPABILITIES_TTL_MS = 10 * 60_000;

// Izvlači sažetak iz odgovora /api/show. Sve provjere su tolerantne: nepoznato polje je null, ne greška.
export function parseShowResponse(data: unknown): OllamaModelDetails {
  const root = (data ?? {}) as {
    details?: Record<string, unknown>;
    model_info?: Record<string, unknown>;
    capabilities?: unknown;
  };
  const details = root.details ?? {};
  const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
  // Ključ je prefiksiran arhitekturom (npr. "gemma4.context_length"), pa tražimo po sufiksu.
  let contextLength: number | null = null;
  for (const [key, value] of Object.entries(root.model_info ?? {})) {
    if (key.endsWith('.context_length') && typeof value === 'number' && Number.isFinite(value)) {
      contextLength = value;
      break;
    }
  }
  const capabilities = Array.isArray(root.capabilities)
    ? root.capabilities.filter((c): c is string => typeof c === 'string')
    : [];
  return {
    family: str(details.family),
    parameter_size: str(details.parameter_size),
    quantization_level: str(details.quantization_level),
    context_length: contextLength,
    capabilities,
  };
}

export function createOllamaClient(
  baseUrl: string = OLLAMA_BASE_URL,
  timeoutMs = 5000,
  fetchImpl: FetchLike = fetch
): OllamaClient {
  assertLoopback(baseUrl);
  const base = baseUrl.replace(/\/+$/, '');
  const showCache = new Map<string, { value: OllamaModelDetails; expiresAt: number }>();

  async function request(path: string, init?: RequestInit): Promise<unknown> {
    const res = await fetchImpl(`${base}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new OllamaHttpError(res.status);
    return res.json();
  }

  // Jedan /api/show poziv po modelu (keš). Neuspjeh (izuzetak) se propagira i ne ulazi u keš.
  async function details(model: string): Promise<OllamaModelDetails> {
    const hit = showCache.get(model);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
    const data = await request('/api/show', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
    });
    const value = parseShowResponse(data);
    showCache.set(model, { value, expiresAt: Date.now() + CAPABILITIES_TTL_MS });
    return value;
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

    details,

    async capabilities(model: string) {
      return (await details(model)).capabilities;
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
