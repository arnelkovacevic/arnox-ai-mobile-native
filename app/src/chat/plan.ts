// Čista logika za regeneraciju, uređivanje i zahtjev ka serveru (testira se u Jestu).
import type { ChatTurn } from '@/api/chat';
import { buildHistory, HISTORY_MAX_CHARS } from './history';

export interface PlainMessage {
  id?: number;
  role: 'user' | 'bot';
  content: string;
}

// Regeneracija: zadnji odgovor se briše i ponovo se traži odgovor na zadnju korisničku poruku.
// Vraća indeks te korisničke poruke, ili -1 ako je nema.
export function regenerateTarget(messages: PlainMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return i;
  }
  return -1;
}

// Uređivanje: poruka se mijenja i sve poslije nje se briše. Vraća indeks (samo korisničke poruke se uređuju).
export function editTarget(messages: PlainMessage[], messageId: number): number {
  const index = messages.findIndex((m) => m.id === messageId);
  if (index === -1 || messages[index].role !== 'user') return -1;
  return index;
}

// Zahtjev ka serveru: sistemski prompt prvi (ako postoji), pa istorija u granicama budžeta.
export function buildRequestMessages(systemPrompt: string, messages: PlainMessage[]): ChatTurn[] {
  const prompt = systemPrompt.trim();
  const budget = Math.max(1000, HISTORY_MAX_CHARS - prompt.length);
  const history = buildHistory(messages.map((m) => ({ role: m.role, content: m.content })), budget);
  return prompt ? [{ role: 'system', content: prompt }, ...history] : history;
}

// Procjena tokena: otprilike 4 znaka po tokenu. Ovo je PROCJENA, ne brojanje tokena modela.
export function estimateTokens(texts: string[]): number {
  const chars = texts.reduce((sum, t) => sum + t.length, 0);
  return Math.ceil(chars / 4);
}
