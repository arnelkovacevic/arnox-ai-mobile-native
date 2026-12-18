// Cloud slike idu DIREKTNO s telefona provajderu (OpenAI, Gemini, OpenRouter), kao i cloud chat bez alata.
// Server ne učestvuje. Svaka slika se plaća. Ključ i opis se nikad ne loguju.
import { GEMINI_BASE } from './gemini-models';
import type { ImageProvider } from './image-models';
import type { ImageFormat, ImagesResult } from './images';
import { OPENAI_BASE } from './openai-models';
import { OPENROUTER_BASE } from './openrouter-models';

// Slika visokog kvaliteta se pravi i po par minuta.
export const CLOUD_IMAGE_TIMEOUT_MS = 240_000;

const RATIO: Record<ImageFormat, string> = { square: '1:1', portrait: '2:3', landscape: '3:2' };
const OPENAI_SIZE: Record<ImageFormat, string> = { square: '1024x1024', portrait: '1024x1536', landscape: '1536x1024' };
const NAMES: Record<ImageProvider, string> = { openai: 'OpenAI', gemini: 'Google Gemini', openrouter: 'OpenRouter' };
// Gemini Interactions API je zasebna putanja od OpenAI-kompatibilne.
const GEMINI_INTERACTIONS = `${GEMINI_BASE.replace(/\/openai\/?$/, '')}/interactions`;

export function cloudImageRequest(provider: ImageProvider, key: string, model: string, prompt: string, format: ImageFormat) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider === 'gemini') {
    headers['x-goog-api-key'] = key;
    headers['Api-Revision'] = '2026-05-20';
    return {
      url: GEMINI_INTERACTIONS,
      headers,
      body: { model, input: [{ type: 'text', text: prompt }], response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: RATIO[format] } },
    };
  }
  headers.Authorization = `Bearer ${key}`;
  if (provider === 'openai') {
    return { url: `${OPENAI_BASE}/images/generations`, headers, body: { model, prompt, size: OPENAI_SIZE[format], n: 1, output_format: 'jpeg' } };
  }
  return { url: `${OPENROUTER_BASE}/images`, headers, body: { model, prompt, aspect_ratio: RATIO[format], response_format: 'b64_json' } };
}

export function imageFromResponse(provider: ImageProvider, body: unknown): string | null {
  if (provider === 'gemini') {
    const steps = (body as { steps?: { type?: string; content?: { type?: string; data?: unknown }[] }[] } | null)?.steps;
    for (const step of Array.isArray(steps) ? steps : []) {
      if (step.type !== 'model_output') continue;
      const image = step.content?.find((c) => c.type === 'image');
      if (typeof image?.data === 'string' && image.data !== '') return image.data;
    }
    return null;
  }
  const data = (body as { data?: { b64_json?: unknown }[] } | null)?.data?.[0]?.b64_json;
  return typeof data === 'string' && data !== '' ? data : null;
}

function errorCode(provider: ImageProvider, status: number, text: string): string {
  if (/moderation_blocked|content_policy/.test(text)) return 'image_refused';
  if (status === 401 || status === 403 || (provider === 'gemini' && status === 400 && text.includes('API key'))) return 'cloud_bad_key';
  if (status === 402 || (status === 429 && text.includes('insufficient_quota'))) return 'cloud_no_credit';
  if (status === 404) return 'cloud_model_missing';
  if (status === 429) return 'cloud_rate_limited';
  return 'cloud_error';
}

export async function generateCloudImage(
  provider: ImageProvider,
  key: string,
  input: { model: string; prompt: string; format: ImageFormat },
  fetchImpl: typeof fetch = fetch
): Promise<ImagesResult<string>> {
  const name = NAMES[provider];
  const { url, headers, body } = cloudImageRequest(provider, key.trim(), input.model, input.prompt, input.format);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLOUD_IMAGE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: { code: errorCode(provider, res.status, text), name, status: String(res.status) } };
    }
    const image = imageFromResponse(provider, await res.json().catch(() => null));
    return image ? { ok: true, value: image } : { ok: false, error: { code: 'image_refused', name } };
  } catch {
    return { ok: false, error: { code: controller.signal.aborted ? 'timeout' : 'cloud_unreachable', name } };
  } finally {
    clearTimeout(timer);
  }
}
