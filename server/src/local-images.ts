// Lokalni modeli za slike: bilo koji servis na OVOM računaru sa standardnim (OpenAI) images API-jem.
// Adresa je LOCAL_IMAGE_URL. Ollama trenutno ne pravi slike, pa bez te adrese nema lokalnih modela.
// Cloud slike NE idu kroz server: telefon ih traži direktno od provajdera. Opis se nikad ne loguje.
import type { FetchLike } from './openrouter.js';

export type ImageFormat = 'square' | 'portrait' | 'landscape';
export const IMAGE_FORMATS: ImageFormat[] = ['square', 'portrait', 'landscape'];
export const IMAGE_PROMPT_MAX_CHARS = 4000;
// Lokalno pravljenje može trajati više minuta.
export const LOCAL_IMAGE_TIMEOUT_MS = 600_000;

const SIZE: Record<ImageFormat, string> = { square: '1024x1024', portrait: '1024x1536', landscape: '1536x1024' };

export interface LocalImageClient {
  listModels(): Promise<string[]>;
  // Vraća sliku kao base64.
  generate(req: { model: string; prompt: string; format: ImageFormat }): Promise<string>;
}

export function createLocalImageClient(options: { baseUrl: string; fetchImpl?: FetchLike; timeoutMs?: number }): LocalImageClient {
  const base = options.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);

  const json = async (path: string, init: RequestInit, timeoutMs: number): Promise<unknown> => {
    const res = await fetchImpl(`${base}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`local_image_http_${res.status}`);
    return res.json();
  };

  return {
    async listModels() {
      const body = (await json('/v1/models', {}, 5_000)) as { data?: unknown } | null;
      const data = Array.isArray(body?.data) ? body.data : [];
      return data.map((m) => (m as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string' && id !== '');
    },
    async generate({ model, prompt, format }) {
      const body = (await json(
        '/v1/images/generations',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, prompt, size: SIZE[format], n: 1, response_format: 'b64_json' }),
        },
        options.timeoutMs ?? LOCAL_IMAGE_TIMEOUT_MS
      )) as { data?: { b64_json?: unknown }[] } | null;
      const image = body?.data?.[0]?.b64_json;
      if (typeof image !== 'string' || image === '') throw new Error('local_image_empty');
      return image;
    },
  };
}
