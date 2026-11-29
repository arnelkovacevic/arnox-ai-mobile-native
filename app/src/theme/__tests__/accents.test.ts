/** @jest-environment node */
import { ACCENT_IDS, accentValue, isAccentId } from '@/theme/accents';

describe('boje naglaska', () => {
  it('pet izbora: plava, ljubičasta, crvena, zelena, narandžasta', () => {
    expect(ACCENT_IDS).toEqual(['blue', 'purple', 'red', 'green', 'orange']);
  });

  it('svaka boja ima vrijednost za svijetlu i tamnu temu, u formatu #RRGGBB', () => {
    for (const id of ACCENT_IDS) {
      expect(accentValue(id, 'dark')).toMatch(/^#[0-9A-F]{6}$/i);
      expect(accentValue(id, 'light')).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('nepoznata vrijednost se ne prihvata', () => {
    expect(isAccentId('blue')).toBe(true);
    expect(isAccentId('pink')).toBe(false);
    expect(isAccentId(undefined)).toBe(false);
  });
});
