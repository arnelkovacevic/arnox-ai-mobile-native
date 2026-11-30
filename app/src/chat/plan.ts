// Čista logika za regeneraciju, uređivanje i zahtjev ka serveru (testira se u Jestu).
import type { ChatTurn } from '@/api/chat';
import { buildHistoryInfo, HISTORY_MAX_CHARS } from './history';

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

export interface RequestInfo {
  messages: ChatTurn[];
  // Poruke izostavljene na klijentu zbog limita (prijavljuju se korisniku).
  dropped: number;
}

// Zahtjev ka serveru: sistemski prompt prvi (ako postoji), pa istorija u granicama limita.
export function buildRequestInfo(systemPrompt: string, messages: PlainMessage[]): RequestInfo {
  const prompt = systemPrompt.trim();
  const budget = Math.max(1000, HISTORY_MAX_CHARS - prompt.length);
  const { turns, dropped } = buildHistoryInfo(messages.map((m) => ({ role: m.role, content: m.content })), budget);
  return { messages: prompt ? [{ role: 'system', content: prompt }, ...turns] : turns, dropped };
}

export function buildRequestMessages(systemPrompt: string, messages: PlainMessage[]): ChatTurn[] {
  return buildRequestInfo(systemPrompt, messages).messages;
}

// Procjena tokena: otprilike 4 znaka po tokenu. Ovo je PROCJENA, ne brojanje tokena modela.
export function estimateTokens(texts: string[]): number {
  const chars = texts.reduce((sum, t) => sum + t.length, 0);
  return Math.ceil(chars / 4);
}
