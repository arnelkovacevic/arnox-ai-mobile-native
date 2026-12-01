// Most kalendara: telefon čeka zahtjeve sa servera (dugi poziv) i šalje odgovor za svaki. Zahtjev vezan za sesiju.
import type { BridgeAnswer } from '@/calendar/bridge-logic';

export interface BridgeRequestIn {
  id: string;
  op: string;
  params: Record<string, unknown>;
}

// Dugi poziv: server vraća odmah ako ima zahtjeva, inače posle ~20 s prazan niz.
export async function pollBridgeRequests(serverUrl: string, token: string): Promise<BridgeRequestIn[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${serverUrl}/calendar/requests`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) throw new Error('bridge_poll');
    const body = (await res.json()) as { requests?: BridgeRequestIn[] };
    return body.requests ?? [];
  } finally {
    clearTimeout(timer);
  }
}

export async function postBridgeAnswer(serverUrl: string, token: string, id: string, answer: BridgeAnswer): Promise<void> {
  const res = await fetch(`${serverUrl}/calendar/responses`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, ...answer }),
  });
  if (!res.ok && res.status !== 404) throw new Error('bridge_answer');
}
