// Glas u tekst: snimak (base64, m4a) šalje se na server, koji vraća tekst (POST /voice/transcribe).
// Snimak se ne čuva na serveru; aplikacija ga briše odmah nakon slanja.
export type VoiceApiCode = 'unauthorized' | 'network' | 'timeout' | 'unavailable' | 'too_large' | 'bad' | 'unexpected';

export type VoiceResult = { ok: true; text: string } | { ok: false; code: VoiceApiCode };

// Prepisivanje može trajati nekoliko sekundi (Mac, model small), pa je rok duži od obične veze.
const VOICE_TIMEOUT_MS = 150_000;

export async function transcribeVoice(serverUrl: string, token: string, data: string, mime: string): Promise<VoiceResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VOICE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/voice/transcribe`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, mime }),
      signal: controller.signal,
    });
  } catch {
    return { ok: false, code: controller.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) return { ok: false, code: 'unauthorized' };
  if (res.status === 504) return { ok: false, code: 'timeout' };
  if (res.status === 503) return { ok: false, code: 'unavailable' };
  if (res.status === 413) return { ok: false, code: 'too_large' };
  if (res.status === 400 || res.status === 415) return { ok: false, code: 'bad' };
  if (!res.ok) return { ok: false, code: 'unexpected' };
  try {
    const body = (await res.json()) as { text?: unknown };
    return typeof body.text === 'string' ? { ok: true, text: body.text } : { ok: false, code: 'unexpected' };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}

// Stanje glasa na serveru (za Postavke): spremno ili nije, i naziv modela. Bez putanja na disku.
export interface VoiceStatus {
  available: boolean;
  engine: string;
  model: string;
}

export async function fetchVoiceStatus(serverUrl: string, token: string): Promise<VoiceStatus | null> {
  try {
    const res = await fetch(`${serverUrl}/voice/status`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<VoiceStatus>;
    if (typeof body.available !== 'boolean' || typeof body.model !== 'string') return null;
    return { available: body.available, engine: typeof body.engine === 'string' ? body.engine : '', model: body.model };
  } catch {
    return null;
  }
}
