import { palettes } from '@/constants/tokens';
import { ACCENT_IDS, ACCENTS } from '@/theme/accents';

// Boja poruka korisnika. Zadana je siva iz palete teme (u postavkama: null). Ostalo je izbor iz palete.
// Paleta je mreža kao u Wordu: prvi red su nijanse sive, ispod su boje (10 tonova, 5 svjetlina).

// Hex boja iz nijanse (0-360), zasićenja i svjetline (0-1).
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return ('#' + to(r) + to(g) + to(b)).toUpperCase();
}

// Mreža izbora (60 polja, 10 u redu, 6 redova):
// 1. red: sive, uključujući zadanu sivu poruka za obje teme (identične vrijednosti iz palete).
// 2. red: boje naglaska, tamna i svijetla varijanta (identične vrijednosti iz theme/accents.ts).
// 3-6. red: nijanse ostalih boja.
export function bubbleGrid(): string[] {
  const greys = [
    '#000000',
    '#1C1C1E',
    palettes.dark.bubble,
    '#48484A',
    '#636366',
    '#8E8E93',
    '#AEAEB2',
    '#D1D1D6',
    palettes.light.bubble,
    '#FFFFFF',
  ];
  const accents = ACCENT_IDS.flatMap((id) => [ACCENTS[id].dark, ACCENTS[id].light]);
  const hues = [0.3, 0.45, 0.6, 0.75].flatMap((l) => Array.from({ length: 10 }, (_, i) => hslToHex(i * 36, 0.8, l)));
  return [...greys, ...accents, ...hues];
}

// Prihvata #RGB ili #RRGGBB (sa ili bez #). Vraća #RRGGBB velikim slovima ili null.
export function normalizeHex(raw: string): string | null {
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) return ('#' + s.split('').map((c) => c + c).join('')).toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return ('#' + s).toUpperCase();
  return null;
}

// Boja teksta preko poruke: tamna pozadina dobija bijeli tekst, svijetla crni.
export function bubbleTextColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#000000' : '#FFFFFF';
}
