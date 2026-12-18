// Lista modela sa Anthropic-a (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka Anthropic-u.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const ANTHROPIC_BASE = 'https://api.anthropic.com/v1';

// Zaglavlja za sve zahtjeve ka Anthropic-u. Posljednje zaglavlje treba samo web razvoju (CORS u browseru).
export function anthropicHeaders(key: string): Record<string, string> {
  return {
    Authorization: `Bearer ${key.trim()}`,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

// Odgovor /models: { data: [{ id, display_name }] }. Redoslijed je od Anthropic-a (noviji prvi).
export function parseAnthropicModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    if (typeof id !== 'string' || !id.startsWith('claude-')) continue;
    const display = (m as { display_name?: unknown }).display_name;
    const vision = (m as { capabilities?: { image_input?: { supported?: unknown } } | null }).capabilities?.image_input?.supported;
    out.push({ id, name: typeof display === 'string' && display !== '' ? display : id, ...(typeof vision === 'boolean' ? { vision } : {}) });
  }
  return out;
}

export async function fetchAnthropicModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${ANTHROPIC_BASE}/models?limit=100`, {
      headers: { ...anthropicHeaders(key), Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseAnthropicModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
