// Lista modela sa Kimi-ja (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka Moonshot-u.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const KIMI_BASE = 'https://api.moonshot.ai/v1';

// Odgovor /models: { data: [{ id }] }.
export function parseKimiModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    if (typeof id !== 'string' || !/^(kimi|moonshot)-/.test(id)) continue;
    out.push({ id, name: id });
  }
  return out.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
}

export async function fetchKimiModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${KIMI_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseKimiModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
