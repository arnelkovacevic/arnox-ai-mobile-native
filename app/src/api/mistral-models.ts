// Lista modela sa Mistral-a (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka Mistral-u.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const MISTRAL_BASE = 'https://api.mistral.ai/v1';

// Odgovor /models: { data: [{ id, capabilities: { completion_chat } }] }. Samo modeli za razgovor.
export function parseMistralModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out = new Map<string, OpenRouterModel>();
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    const chat = (m as { capabilities?: { completion_chat?: unknown } }).capabilities?.completion_chat;
    if (typeof id !== 'string' || chat !== true || /embed|ocr|moderation/.test(id)) continue;
    const vision = (m as { capabilities?: { vision?: unknown } }).capabilities?.vision;
    out.set(id, { id, name: id, ...(typeof vision === 'boolean' ? { vision } : {}) });
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

export async function fetchMistralModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${MISTRAL_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseMistralModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
