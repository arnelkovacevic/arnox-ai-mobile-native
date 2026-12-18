// Lista modela sa OpenRoutera (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka openrouter.ai.
export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

export interface OpenRouterModel {
  id: string;
  name: string;
  // Prima li model slike, ako provajder to kaže. Bez polja = nepoznato.
  vision?: boolean;
}

export type OpenRouterListResult =
  | { ok: true; models: OpenRouterModel[] }
  | { ok: false; code: 'no_key' | 'unauthorized' | 'unreachable' | 'unexpected' };

// Odgovor /models: { data: [{ id, name }] }. Neispravne stavke se preskaču.
export function parseOpenRouterModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    if (typeof id !== 'string' || id === '') continue;
    const nm = (m as { name?: unknown }).name;
    const input = (m as { architecture?: { input_modalities?: unknown } }).architecture?.input_modalities;
    out.push({ id, name: typeof nm === 'string' && nm !== '' ? nm : id, ...(Array.isArray(input) ? { vision: input.includes('image') } : {}) });
  }
  return out;
}

export async function fetchOpenRouterModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${OPENROUTER_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseOpenRouterModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}

// Pretraga po nazivu ili ID-ju (bez razlike u velikim slovima).
export function filterModels(models: OpenRouterModel[], query: string): OpenRouterModel[] {
  const q = query.trim().toLowerCase();
  if (q === '') return models;
  return models.filter((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
}

// Uključi ili isključi model u izboru. Redoslijed izbora se čuva.
export function toggleModel(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}
