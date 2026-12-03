// Šta model može, a šta ne, iz liste sposobnosti iz Ollame. Vraća ključeve za i18n (ne gotov tekst).
// Sposobnost koja nije u listi tretira se kao "ne može" (npr. nema "tools" → nema alata).

export type CapabilityKey = 'canChat' | 'cannotChat' | 'canTools' | 'cannotTools' | 'canVision' | 'cannotVision' | 'canThinking' | 'cannotThinking' | 'canAudio' | 'cannotAudio';

export interface CapabilityLines {
  can: CapabilityKey[];
  cannot: CapabilityKey[];
}

export function capabilityLines(capabilities: string[]): CapabilityLines {
  const has = (c: string) => capabilities.includes(c);
  const pair = (ok: boolean, yes: CapabilityKey, no: CapabilityKey): CapabilityLines => ({
    can: ok ? [yes] : [],
    cannot: ok ? [] : [no],
  });
  const parts = [
    pair(has('completion'), 'canChat', 'cannotChat'),
    pair(has('tools'), 'canTools', 'cannotTools'),
    pair(has('vision'), 'canVision', 'cannotVision'),
    pair(has('thinking'), 'canThinking', 'cannotThinking'),
    pair(has('audio'), 'canAudio', 'cannotAudio'),
  ];
  return {
    can: parts.flatMap((p) => p.can),
    cannot: parts.flatMap((p) => p.cannot),
  };
}
