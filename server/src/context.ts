// Kontekst koji se šalje modelu. Istorija u bazi ostaje potpuna; ovdje se samo bira šta ide modelu.
// Budžet je procjena: tokeni ≈ znakovi / 3 (nije brojanje tokena modela).
import type { OllamaMessage } from './ollama.js';

// Sistemske poruke se uvijek šalju. Ostale poruke (istorija) moraju stati u budžet.
export interface TrimResult {
  messages: OllamaMessage[];
  dropped: number; // broj izbačenih poruka iz istorije
}

export function estimateTokensOf(text: string): number {
  return Math.ceil(text.length / 3);
}

// Zadnja (trenutna) korisnička poruka se UVIJEK zadržava, čak i ako sama prelazi budžet.
// Istorija se bira od najnovije ka najstarijoj dok stane u budžet; ostatak se izbacuje.
// Poruke alata nisu dio istorije (klijent šalje samo user/assistant), pa nema para koji se razdvaja.
export function trimHistory(messages: OllamaMessage[], budgetTokens: number): TrimResult {
  const system = messages.filter((m) => m.role === 'system');
  const history = messages.filter((m) => m.role !== 'system');
  if (history.length === 0) return { messages: system, dropped: 0 };

  const lastUserIndex = (() => {
    for (let i = history.length - 1; i >= 0; i--) if (history[i].role === 'user') return i;
    return -1;
  })();

  const kept = new Array<boolean>(history.length).fill(false);
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const cost = estimateTokensOf(history[i].content);
    const mustKeep = i === lastUserIndex;
    if (mustKeep || used + cost <= budgetTokens) {
      kept[i] = true;
      used += cost;
    } else {
      // Čim jedna poruka ne stane, sve starije se također izbacuju (istorija ostaje kontinuirana).
      break;
    }
  }
  const keptHistory = history.filter((_, i) => kept[i]);
  return { messages: [...system, ...keptHistory], dropped: history.length - keptHistory.length };
}
