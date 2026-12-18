// Lista modela koji PRAVE slike, direktno od provajdera (uz ključ korisnika). Imena modela nisu upisana u kod.
import { GEMINI_BASE } from './gemini-models';
import { OPENAI_BASE } from './openai-models';
import { OPENROUTER_BASE, parseOpenRouterModels, type OpenRouterModel } from './openrouter-models';

export type ImageProvider = 'openai' | 'gemini' | 'openrouter';
export const IMAGE_PROVIDERS: ImageProvider[] = ['openai', 'gemini', 'openrouter'];

const URLS: Record<ImageProvider, string> = {
  openai: `${OPENAI_BASE}/models`,
  gemini: `${GEMINI_BASE}/models`,
  openrouter: `${OPENROUTER_BASE}/models?output_modalities=image`,
};

export function parseImageModels(provider: ImageProvider, body: unknown): OpenRouterModel[] {
  if (provider === 'openrouter') return parseOpenRouterModels(body);
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  // OpenAI i Gemini u listi ne kažu šta model pravi, pa se bira po oznaci u ID-ju.
  const pattern = provider === 'openai' ? /^(gpt-image|chatgpt-image)/ : /image|banana/;
  return data
    .map((m) => (m as { id?: unknown })?.id)
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.replace(/^models\//, ''))
    .filter((id) => pattern.test(id) && !/embedding/.test(id))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((id) => ({ id, name: id }));
}

// Modeli jednog provajdera; greška ili loš ključ daju praznu listu i "false".
export async function fetchImageModels(provider: ImageProvider, key: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; models: OpenRouterModel[] }> {
  try {
    const res = await fetchImpl(URLS[provider], { headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' } });
    if (!res.ok) return { ok: false, models: [] };
    return { ok: true, models: parseImageModels(provider, await res.json()) };
  } catch {
    return { ok: false, models: [] };
  }
}
