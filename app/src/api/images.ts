// LOKALNI modeli za slike i njihova galerija: idu preko servera korisnika (slika se tamo i čuva).
// Cloud slike ne idu ovuda (vidi image-gen.ts). Ništa se ne loguje.
export type ImageFormat = 'square' | 'portrait' | 'landscape';

export interface GeneratedImage {
  id: number;
  model: string;
  prompt: string;
  createdAt: number;
}

export type ImagesError = { code: string; name?: string; status?: string };
export type ImagesResult<T> = { ok: true; value: T } | { ok: false; error: ImagesError };

// Lokalno pravljenje može trajati više minuta.
export const GENERATE_TIMEOUT_MS = 620_000;

function parseImage(v: unknown): GeneratedImage | null {
  const i = v as { id?: unknown; model?: unknown; prompt?: unknown; createdAt?: unknown } | null;
  if (!i || typeof i.id !== 'number' || typeof i.model !== 'string') return null;
  return { id: i.id, model: i.model, prompt: typeof i.prompt === 'string' ? i.prompt : '', createdAt: Number(i.createdAt ?? 0) };
}

async function request(url: string, init: RequestInit, timeoutMs: number, fetchImpl: typeof fetch): Promise<ImagesResult<unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    const body = (await res.json().catch(() => ({}))) as { error?: unknown; name?: unknown; status?: unknown };
    if (res.status === 401) return { ok: false, error: { code: 'unauthorized' } };
    if (!res.ok) {
      return {
        ok: false,
        error: {
          code: typeof body.error === 'string' ? body.error : 'server_error',
          ...(typeof body.name === 'string' ? { name: body.name } : {}),
          ...(typeof body.status === 'string' ? { status: body.status } : {}),
        },
      };
    }
    return { ok: true, value: body };
  } catch {
    return { ok: false, error: { code: controller.signal.aborted ? 'timeout' : 'network' } };
  } finally {
    clearTimeout(timer);
  }
}

export async function listImages(serverUrl: string, token: string, fetchImpl: typeof fetch = fetch): Promise<ImagesResult<GeneratedImage[]>> {
  const res = await request(`${serverUrl}/images`, { headers: { Authorization: `Bearer ${token}` } }, 20_000, fetchImpl);
  if (!res.ok) return res;
  const images = (res.value as { images?: unknown }).images;
  return { ok: true, value: (Array.isArray(images) ? images : []).map(parseImage).filter((i): i is GeneratedImage => i !== null) };
}

export async function listLocalImageModels(serverUrl: string, token: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const res = await request(`${serverUrl}/images/models`, { headers: { Authorization: `Bearer ${token}` } }, 10_000, fetchImpl);
  const models = res.ok ? (res.value as { models?: unknown }).models : [];
  return Array.isArray(models) ? models.filter((m): m is string => typeof m === 'string') : [];
}

export async function generateLocalImage(
  serverUrl: string,
  token: string,
  input: { model: string; prompt: string; format: ImageFormat },
  fetchImpl: typeof fetch = fetch
): Promise<ImagesResult<GeneratedImage>> {
  const res = await request(
    `${serverUrl}/images/generate`,
    { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input) },
    GENERATE_TIMEOUT_MS,
    fetchImpl
  );
  if (!res.ok) return res;
  const image = parseImage(res.value);
  return image ? { ok: true, value: image } : { ok: false, error: { code: 'server_error' } };
}
