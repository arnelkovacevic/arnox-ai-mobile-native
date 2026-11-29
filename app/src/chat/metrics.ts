// Pomoćne funkcije za prikaz metrika odgovora (čista logika, testira se).
import type { MessageMeta } from '@/db/conversations';

// Brzina u tokenima po sekundi. Null ako nema podataka ili je trajanje 0.
export function tokensPerSecond(tokens: number | null | undefined, ms: number | null | undefined): number | null {
  if (typeof tokens !== 'number' || typeof ms !== 'number' || ms <= 0) return null;
  return tokens / (ms / 1000);
}

// Sekunde sa dvije decimale, npr. "4.88s". Null ostaje null.
export function formatSeconds(ms: number | null | undefined): string | null {
  if (typeof ms !== 'number' || ms < 0) return null;
  return `${(ms / 1000).toFixed(2)}s`;
}

// Brzina sa jednom decimalom, npr. "11.1 tok/s".
export function formatSpeed(speed: number | null): string | null {
  if (speed === null || !Number.isFinite(speed)) return null;
  return `${speed.toFixed(1)} tok/s`;
}

// Značka ispod odgovora: brzina generisanja (npr. "11.1 tok/s"). Ako generisanje nije izmjereno,
// koristi se ukupno vrijeme. Ako nema ni jednog podatka, prikazuje se "— tok/s". Null: nema metrika.
export function badgeSpeed(meta: MessageMeta | null | undefined): string | null {
  if (!meta) return null;
  const speed =
    tokensPerSecond(meta.completionTokens, meta.evalMs) ??
    tokensPerSecond(meta.completionTokens, meta.totalMs);
  return formatSpeed(speed) ?? '— tok/s';
}
