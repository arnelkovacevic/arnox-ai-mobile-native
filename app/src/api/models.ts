// Lista modela sa servera (GET /models iz M2). Token ide u zaglavlju.
export type ModelsResult =
  | { ok: true; models: { name: string; supportsTools: boolean; supportsVision: boolean; supportsThinking: boolean }[] }
  | { ok: false; code: 'unauthorized' | 'unreachable' | 'unavailable' | 'unexpected' };

export function parseModels(body: unknown): ModelsResult {
  const data = body as { models?: unknown } | null;
  if (!data || !Array.isArray(data.models)) return { ok: false, code: 'unexpected' };
  const models = data.models
    .filter((m): m is { name: string; supports_tools?: unknown; supports_vision?: unknown } =>
      typeof m === 'object' && m !== null && typeof (m as { name?: unknown }).name === 'string')
    .map((m) => ({
      name: m.name,
      supportsTools: m.supports_tools === true,
      supportsVision: m.supports_vision === true,
      supportsThinking: (m as { supports_thinking?: unknown }).supports_thinking === true,
    }));
  return { ok: true, models };
}

export async function fetchModels(
  serverUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModelsResult> {
  let res: Response;
  try {
    res = await fetchImpl(`${serverUrl}/models`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401) return { ok: false, code: 'unauthorized' };
  if (res.status === 503) return { ok: false, code: 'unavailable' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return parseModels(await res.json());
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
