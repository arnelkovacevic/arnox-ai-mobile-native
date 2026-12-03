// Stanje OAuth-a (state) u memoriji servera: kratko važeće, jednokratne vrijednosti koje vežu povratak sa Google-a za korisnika.
import { randomBytes } from 'node:crypto';

// Najduže čekanje na povratak sa Google-a (10 minuta).
export const STATE_TTL_MS = 10 * 60_000;
// Najviše istovremenih čekanja (zaštita od gomilanja).
export const STATE_MAX = 50;

export class OAuthStates {
  private readonly entries = new Map<string, { userId: number; expiresAt: number }>();

  // Novi state za korisnika. Najstariji se izbacuje kad ih ima previše.
  create(userId: number, now: number): string {
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
    while (this.entries.size >= STATE_MAX) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    const state = randomBytes(24).toString('base64url');
    this.entries.set(state, { userId, expiresAt: now + STATE_TTL_MS });
    return state;
  }

  // Vraća userId ako state postoji i nije istekao. State se uvijek briše (jednokratan).
  consume(state: string, now: number): number | null {
    const entry = this.entries.get(state);
    this.entries.delete(state);
    if (!entry || entry.expiresAt <= now) return null;
    return entry.userId;
  }
}
