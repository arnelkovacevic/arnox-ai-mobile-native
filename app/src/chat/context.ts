// Procjena konteksta za indikator "Kontekst: X / Y" (čista logika, testira se u Jestu).
// Pravila su ista kao na serveru (server/src/context.ts): zadnja korisnička poruka se uvijek zadržava,
// istorija se bira od najnovije ka najstarijoj dok stane u budžet. Tokeni su PROCJENA (znakovi / 3).
import type { ChatTurn } from '@/api/chat';

// Mora biti isto kao HISTORY_TOKEN_BUDGET na serveru (server/src/config.ts).
export const CONTEXT_BUDGET_TOKENS = 2500;

export function estimateTurnTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

// Broj procijenjenih tokena istorije koja stane u budžet (bez sistemske poruke).
export function keptHistoryTokens(turns: ChatTurn[], budget: number = CONTEXT_BUDGET_TOKENS): number {
  let lastUser = -1;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'user') {
      lastUser = i;
      break;
    }
  }
  let used = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const cost = estimateTurnTokens(turns[i].content);
    if (i === lastUser || used + cost <= budget) {
      used += cost;
    } else {
      break;
    }
  }
  return used;
}
