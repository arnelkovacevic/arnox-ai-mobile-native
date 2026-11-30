// Testiranje veze sa serverom: JEDAN zahtjev, GET {adresa}/health s Bearer tokenom.
// Ništa drugo se ne šalje. Poziva se samo kad korisnik pritisne "Testiraj vezu".
import { normalizeServerUrl } from '@/storage/backend';

export type HealthResult =
  | { kind: 'ok'; ollamaReachable: boolean }
  | { kind: 'unauthorized' }
  | { kind: 'unreachable' }
  | { kind: 'timeout' }
  | { kind: 'unexpected'; status: number }
  | { kind: 'bad-url' };

export const HEALTH_TIMEOUT_MS = 8000;

// Bez tokena: /health je javan (ne vraća sadržaj razgovora). Prijava se radi kroz modal za račune.
export async function checkHealth(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = HEALTH_TIMEOUT_MS
): Promise<HealthResult> {
  const base = normalizeServerUrl(rawUrl);
  if (!base) return { kind: 'bad-url' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${base}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (!res.ok) return { kind: 'unexpected', status: res.status };

    const body = (await res.json()) as {
      status?: unknown;
      api_version?: unknown;
      ollama?: { reachable?: unknown };
    };
    const reachable = body.ollama?.reachable;
    if (body.status !== 'ok' || typeof body.api_version !== 'string' || typeof reachable !== 'boolean') {
      // HTTP 200, ali nije naš API (npr. neka druga usluga na istoj adresi).
      return { kind: 'unexpected', status: res.status };
    }
    return { kind: 'ok', ollamaReachable: reachable };
  } catch {
    return controller.signal.aborted ? { kind: 'timeout' } : { kind: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
