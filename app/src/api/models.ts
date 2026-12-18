// Lista modela sa servera (GET /models iz M2). Token ide u zaglavlju.
// provider: "ollama" = lokalni model na Macu; "openrouter", "gemini", "anthropic", "openai", "deepseek", "kimi" i "mistral" = cloud modeli (razgovor odlazi van računara).
export type ModelProvider = 'ollama' | 'openrouter' | 'gemini' | 'anthropic' | 'openai' | 'deepseek' | 'kimi' | 'mistral';

export type ModelsResult =
  | {
      ok: true;
      models: {
        name: string;
        // Ime za prikaz (cloud modeli, npr. "Nemotron-550b"); null = prikazuje se name.
        displayName: string | null;
        provider: ModelProvider;
        supportsTools: boolean;
        supportsVision: boolean;
        supportsThinking: boolean;
        supportsAudio: boolean;
      }[];
    }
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
      displayName: (() => {
        const dn = (m as { display_name?: unknown }).display_name;
        return typeof dn === 'string' && dn.trim() !== '' ? dn.trim() : null;
      })(),
      provider: (['openrouter', 'gemini', 'anthropic', 'openai', 'deepseek', 'kimi', 'mistral'].includes((m as { provider?: unknown }).provider as string)
        ? (m as { provider?: unknown }).provider
        : 'ollama') as ModelProvider,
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
      // Rok: kad Mac nije dostupan, lista se ne smije čekati unedogled (cloud modeli sa telefona se prikazuju odmah).
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  if (res.status === 401) return { ok: false, code: 'unauthorized' };
  if (res.status === 503) return { ok: false, code: 'unavailable' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    const parsed = parseModels(await res.json());
    if (parsed.ok) rememberLabels(parsed.models);
    return parsed;
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}

// Imena za prikaz iz zadnje liste modela (id -> ime). Id se i dalje šalje serveru; ime je samo za prikaz.
const labels = new Map<string, string>();

function rememberLabels(models: { name: string; displayName: string | null }[]): void {
  for (const m of models) {
    if (m.displayName) labels.set(m.name, m.displayName);
    else labels.delete(m.name);
  }
}

export type ModelEntry = Extract<ModelsResult, { ok: true }>['models'][number];

// Cloud modeli izabrani na telefonu (direktni režim): ime za prikaz iz sačuvanih naziva.
export function phoneCloudModels(
  selected: string[],
  names: Record<string, string>,
  provider: Exclude<ModelProvider, 'ollama'> = 'openrouter',
  vision: Record<string, boolean> = {}
): ModelEntry[] {
  return selected.map((id) => ({
    name: `${provider}:${id}`,
    displayName: names[id] ?? null,
    provider,
    supportsTools: false,
    supportsVision: vision[id] === true,
    supportsThinking: false,
    supportsAudio: false,
  }));
}

// Spaja listu sa servera sa cloud modelima sa telefona. Bez duplikata. Ako server nije dostupan,
// ostaju samo cloud modeli sa telefona (lokalni zahtijevaju server).
export function withPhoneCloud(result: ModelsResult, phone: ModelEntry[]): ModelsResult {
  if (phone.length === 0) return result;
  rememberLabels(phone);
  if (!result.ok) return { ok: true, models: phone };
  const have = new Set(result.models.map((m) => m.name));
  return { ok: true, models: [...result.models, ...phone.filter((m) => !have.has(m.name))] };
}

// Ime za prikaz za model; bez poznatog imena vraća se sam naziv modela.
export function modelLabel(name: string): string {
  return labels.get(name) ?? name;
}

// Brza provjera da li je server dostupan (kratak rok). Ako nije, cloud chat ide direktno bez alata.
export async function serverReachable(serverUrl: string, token: string): Promise<boolean> {
  try {
    const res = await fetch(`${serverUrl}/health`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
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
