// Boja poruka: mreža izbora, ispravnost hex unosa i automatska boja teksta (crna na svijetlom, bijela na tamnom).
import { palettes } from '@/constants/tokens';
import { ACCENTS } from '@/theme/accents';
import { bubbleGrid, bubbleTextColor, normalizeHex } from '@/theme/bubbles';

describe('bubbleGrid', () => {
  it('ima 60 polja (6 redova po 10), sve su ispravni hex brojevi bez ponavljanja', () => {
    const grid = bubbleGrid();
    expect(grid).toHaveLength(60);
    expect(new Set(grid).size).toBe(60);
    for (const hex of grid) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('sadrži sve boje naglaska i zadanu sivu poruka za obje teme, identične teми', () => {
    const grid = bubbleGrid();
    for (const id of ['blue', 'purple', 'red', 'green', 'orange'] as const) {
      expect(grid).toContain(ACCENTS[id].dark);
      expect(grid).toContain(ACCENTS[id].light);
    }
    expect(grid).toContain(palettes.dark.bubble);
    expect(grid).toContain(palettes.light.bubble);
  });
});

describe('normalizeHex', () => {
  it('prihvata #RGB i #RRGGBB, sa ili bez #, i vraća velika slova', () => {
    expect(normalizeHex('#1e3a8a')).toBe('#1E3A8A');
    expect(normalizeHex('1E3A8A')).toBe('#1E3A8A');
    expect(normalizeHex('#abc')).toBe('#AABBCC');
  });

  it('odbija sve ostalo', () => {
    expect(normalizeHex('')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('#GGGGGG')).toBeNull();
  });
});

describe('bubbleTextColor', () => {
  it('tamna pozadina dobija bijeli tekst, svijetla crni', () => {
    expect(bubbleTextColor('#0A2A6B')).toBe('#FFFFFF');
    expect(bubbleTextColor('#F2F2F7')).toBe('#000000');
  });
});
