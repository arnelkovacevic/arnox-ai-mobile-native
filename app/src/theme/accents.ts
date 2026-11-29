// Boje naglaska (dugmad, prekidači, aktivna stanja). Pet izbora, po jedna vrijednost za svijetlu i tamnu temu.
// Tokeni u tokens.ts se ne mijenjaju; naglasak zamjenjuje samo polje accent u paleti.

export const ACCENT_IDS = ['blue', 'purple', 'red', 'green', 'orange'] as const;
export type AccentId = (typeof ACCENT_IDS)[number];

export const ACCENTS: Record<AccentId, { dark: string; light: string }> = {
  blue: { dark: '#3D7BF7', light: '#2F6BFF' },
  // Viola: malo tamnija nijansa od prethodne.
  purple: { dark: '#9333EA', light: '#7E22CE' },
  red: { dark: '#F04438', light: '#DC2626' },
  green: { dark: '#22C55E', light: '#16A34A' },
  orange: { dark: '#F97316', light: '#EA580C' },
};

export function isAccentId(value: unknown): value is AccentId {
  return typeof value === 'string' && (ACCENT_IDS as readonly string[]).includes(value);
}

export function accentValue(id: AccentId, scheme: 'light' | 'dark'): string {
  return ACCENTS[id][scheme];
}
