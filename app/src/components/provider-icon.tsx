// Ikona provajdera za ekran Veze. Ako postoji službeni SVG (brand-svgs.ts), prikazuje se on;
// inače glif. Novi SVG se dodaje u reference/screenshots, pa se generiše brand-svgs.ts.
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { SvgXml } from 'react-native-svg';
import { BRAND_SVG } from './brand-svgs';

type IconName = ComponentProps<typeof Ionicons>['name'];

const GLYPH: Record<string, IconName> = {
  openrouter: 'git-network-outline',
  gemini: 'sparkles-outline',
  deepseek: 'water-outline',
  kimi: 'moon-outline',
  openai: 'infinite-outline',
  anthropic: 'flame-outline',
  custom: 'apps-outline',
  llamacpp: 'laptop-outline',
  vllm: 'laptop-outline',
  sglang: 'laptop-outline',
  ollama: 'server-outline',
  zai: 'ellipse-outline',
  mistral: 'ellipse-outline',
  minimax: 'ellipse-outline',
};

export function ProviderIcon({ icon, size = 22, color }: { icon: string; size?: number; color: string }) {
  const xml = BRAND_SVG[icon];
  if (xml) {
    // Boja se primjenjuje na "currentColor" elemente; službeni logotipi zadržavaju svoje boje.
    return <SvgXml xml={xml} width={size} height={size} color={color} />;
  }
  return <Ionicons name={GLYPH[icon] ?? 'ellipse-outline'} size={size} color={color} />;
}
