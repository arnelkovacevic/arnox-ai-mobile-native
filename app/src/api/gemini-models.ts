// Lista modela sa Google Gemini-ja (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka Google-u.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';

// Modeli koji nisu za tekstualni razgovor (slike, zvuk, video, pretvaranje teksta u vektore i slično).
const NOT_CHAT = /embedding|tts|image|live|transcribe|audio|veo|imagen|lyria|aqa|robotics|computer-use|translate/;

// Odgovor /models: { data: [{ id }] }. Id može imati prefiks "models/", koji se skida.
export function parseGeminiModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const raw = (m as { id?: unknown })?.id;
    if (typeof raw !== 'string') continue;
    const id = raw.replace(/^models\//, '');
    if (!/^(gemini|gemma)-/.test(id) || NOT_CHAT.test(id)) continue;
    const display = (m as { display_name?: unknown }).display_name;
    out.push({ id, name: typeof display === 'string' && display !== '' ? display : id });
  }
  // Noviji modeli (veći broj verzije) idu prvi.
  return out.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
}

export async function fetchGeminiModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${GEMINI_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  // Google za neispravan ključ vraća 400, ne 401.
  if (res.status === 400 || res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseGeminiModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
