// Periodični upis djelimičnog odgovora dok posao radi: upisuje se kad prođe 2 s ili 50 tokena od zadnjeg upisa.
export const FLUSH_INTERVAL_MS = 2000;
export const FLUSH_TOKENS = 50;

export function shouldFlushPartial(state: { elapsedMs: number; tokenCount: number }): boolean {
  return state.elapsedMs >= FLUSH_INTERVAL_MS || state.tokenCount >= FLUSH_TOKENS;
}
