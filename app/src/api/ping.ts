// Javna provjera adrese servera: GET {adresa}/ping (bez tokena). Potvrđuje da je na adresi Arnox server.
// Ništa drugo se ne šalje. Ne baca greške: uvijek vraća rezultat s razlogom.

export const PING_TIMEOUT_MS = 8000;

export type PingReason = 'unreachable' | 'timeout' | 'not-arnox' | 'server-error';
export type PingResult = { ok: true; version: string } | { ok: false; reason: PingReason };

export async function pingServer(
  url: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<PingResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? PING_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${url}/ping`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    // Greška na serveru (5xx) je drugačija poruka od odgovora koji nije Arnox.
    if (res.status >= 500) return { ok: false, reason: 'server-error' };
    if (!res.ok) return { ok: false, reason: 'not-arnox' };
    // Tijelo koje nije JSON nije Arnox (a prekid zbog isteka vremena ostaje timeout).
    let body: { app?: unknown; version?: unknown };
    try {
      body = (await res.json()) as { app?: unknown; version?: unknown };
    } catch {
      return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'not-arnox' };
    }
    if (body.app !== 'arnox' || typeof body.version !== 'string') return { ok: false, reason: 'not-arnox' };
    return { ok: true, version: body.version };
  } catch {
    return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
