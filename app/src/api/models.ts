// Lista modela sa servera (GET /models iz M2). Token ide u zaglavlju.
export type ModelsResult =
  | { ok: true; models: { name: string; supportsTools: boolean; supportsVision: boolean; supportsThinking: boolean; supportsAudio: boolean }[] }
  | { ok: false; code: 'unauthorized' | 'unreachable' | 'unavailable' | 'unexpected' };

// Detalji jednog modela (GET /models/info?name=...): sažetak iz Ollame, bez template-a i modelfile-a.
export interface ModelInfo {
  name: string;
  family: string | null;
  parameterSize: string | null;
  quantization: string | null;
  contextLength: number | null;
  capabilities: string[];
}

export type ModelInfoResult =
  | { ok: true; info: ModelInfo }
  | { ok: false; code: 'unauthorized' | 'unreachable' | 'not_found' | 'unavailable' | 'unexpected' };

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
      supportsAudio: (m as { supports_audio?: unknown }).supports_audio === true,
    }));
  return { ok: true, models };
}

export function parseModelInfo(body: unknown): ModelInfoResult {
  const d = body as Record<string, unknown> | null;
  if (!d || typeof d !== 'object' || typeof d.name !== 'string') return { ok: false, code: 'unexpected' };
  const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const capabilities = Array.isArray(d.capabilities)
    ? d.capabilities.filter((c): c is string => typeof c === 'string')
    : [];
  return {
    ok: true,
    info: {
      name: d.name,
      family: str(d.family),
      parameterSize: str(d.parameter_size),
      quantization: str(d.quantization_level),
      contextLength: num(d.context_length),
      capabilities,
    },
  };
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

export async function fetchModelInfo(
  serverUrl: string,
  token: string,
  name: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModelInfoResult> {
  let res: Response;
  try {
    res = await fetchImpl(`${serverUrl}/models/info?name=${encodeURIComponent(name)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401) return { ok: false, code: 'unauthorized' };
  if (res.status === 404) return { ok: false, code: 'not_found' };
  if (res.status === 503) return { ok: false, code: 'unavailable' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    return parseModelInfo(await res.json());
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}
