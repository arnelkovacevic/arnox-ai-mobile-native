// Admin: ARX kod za povezivanje sa servera (GET /pairing-code). Kod se NIKAD ne računa na klijentu.
export type PairingErrorCode = 'network' | 'timeout' | 'unauthorized' | 'forbidden' | 'not_configured' | 'server';

export class PairingApiError extends Error {
  constructor(public readonly code: PairingErrorCode) {
    super(code);
    this.name = 'PairingApiError';
  }
}

export interface PairingCodeResponse {
  code: string;
  formatVersion: number;
}

export async function getPairingCode(serverUrl: string, token: string): Promise<PairingCodeResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/pairing-code`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    throw new PairingApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) throw new PairingApiError('unauthorized');
  if (res.status === 403) throw new PairingApiError('forbidden');
  if (res.status === 503) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (body?.error === 'public_url_not_set') throw new PairingApiError('not_configured');
    throw new PairingApiError('server');
  }
  if (!res.ok) throw new PairingApiError('server');
  const body = (await res.json()) as Partial<PairingCodeResponse>;
  if (typeof body.code !== 'string' || typeof body.formatVersion !== 'number') throw new PairingApiError('server');
  return { code: body.code, formatVersion: body.formatVersion };
}
