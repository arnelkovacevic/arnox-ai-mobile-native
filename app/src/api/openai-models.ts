// Lista modela sa OpenAI-ja (direktno sa telefona, uz ključ korisnika). Ključ ide samo ka OpenAI-ju.
import type { OpenRouterListResult, OpenRouterModel } from './openrouter-models';

export const OPENAI_BASE = 'https://api.openai.com/v1';

// Modeli koji nisu za tekstualni razgovor.
const NOT_CHAT = /image|audio|realtime|live|transcribe|whisper|tts|embedding|moderation|search|instruct|cyber|codex|deep-research/;

// Odgovor /models: { data: [{ id }] }.
export function parseOpenAiModels(body: unknown): OpenRouterModel[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  for (const m of data) {
    const id = (m as { id?: unknown })?.id;
    if (typeof id !== 'string' || !/^(gpt-|o\d|chatgpt-)/.test(id) || NOT_CHAT.test(id)) continue;
    out.push({ id, name: id });
  }
  // Noviji modeli (veći broj verzije) idu prvi.
  return out.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
}

export async function fetchOpenAiModels(key: string, fetchImpl: typeof fetch = fetch): Promise<OpenRouterListResult> {
  if (key.trim() === '') return { ok: false, code: 'no_key' };
  let res: Response;
  try {
    res = await fetchImpl(`${OPENAI_BASE}/models`, {
      headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: 'unauthorized' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return { ok: true, models: parseOpenAiModels(await res.json()) };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
