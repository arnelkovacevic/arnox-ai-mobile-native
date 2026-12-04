// Talas glasa: pretvaranje jačine (dB) u visinu stupca. Bez nativnih modula (testira se u Jestu).

// Broj stupaca talasa.
export const WAVE_BARS = 36;

// Jačina u decibelima (od -60 do 0) pretvara se u 0..1. Tiho je blizu nule.
export function levelFromMetering(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0.05;
  const clamped = Math.max(-60, Math.min(0, db));
  return Math.max(0.05, (clamped + 60) / 60);
}
