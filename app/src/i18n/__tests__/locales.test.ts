/** @jest-environment node */
import bs from '@/i18n/locales/bs.json';
import en from '@/i18n/locales/en.json';
import itDict from '@/i18n/locales/it.json';
import de from '@/i18n/locales/de.json';

// Svi jezici moraju imati iste ključeve kao bosanski (nema "rupa" u prijevodima).
describe('prijevodi', () => {
  const base = Object.keys(bs).sort();
  it.each([
    ['en', en],
    ['it', itDict],
    ['de', de],
  ])('%s ima sve ključeve kao bs', (_name, dict) => {
    expect(Object.keys(dict).sort()).toEqual(base);
  });

  it('liste imaju isti broj stavki (introTitles)', () => {
    expect(en.introTitles).toHaveLength(bs.introTitles.length);
    expect(itDict.introTitles).toHaveLength(bs.introTitles.length);
    expect(de.introTitles).toHaveLength(bs.introTitles.length);
  });

  it('nijedan prijevod nije prazan', () => {
    for (const dict of [bs, en, itDict, de]) {
      for (const [key, value] of Object.entries(dict)) {
        if (Array.isArray(value)) {
          expect({ key, ok: value.every((v) => v.trim().length > 0) }).toEqual({ key, ok: true });
        } else {
          expect({ key, ok: value.trim().length > 0 }).toEqual({ key, ok: true });
        }
      }
    }
  });
});
