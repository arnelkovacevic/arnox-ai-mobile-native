// Lista modela sa DeepSeek-a (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka DeepSeek-u.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const DEEPSEEK_BASE = 'https://api.deepseek.com';

// Odgovor /models: { data: [{ id, name? }] }.
export function parseDeepSeekModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    if (typeof id !== 'string') continue;
    const name = (m as { name?: unknown }).name;
    out.push({ id, name: typeof name === 'string' && name !== '' ? name : id });
  }
  return out;
}

export async function fetchDeepSeekModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${DEEPSEEK_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseDeepSeekModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
