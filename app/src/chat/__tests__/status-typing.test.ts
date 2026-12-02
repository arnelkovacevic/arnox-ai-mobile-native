// Ispis statusne linije slovo-po-slovo, smanjeno kretanje i tekstovi bez završnih tačkica (sva četiri jezika).
import { TYPE_MS, typewriterSteps, typewriterText } from '@/chat/status-typing';
import bs from '@/i18n/locales/bs.json';
import en from '@/i18n/locales/en.json';
import itLocale from '@/i18n/locales/it.json';
import de from '@/i18n/locales/de.json';

describe('typewriterSteps', () => {
  it('ispisuje po slovo i završava punim tekstom', () => {
    const steps = typewriterSteps('Razmišljam');
    expect(steps[0]).toBe('');
    expect(steps[1]).toBe('R');
    expect(steps[steps.length - 1]).toBe('Razmišljam');
    expect(steps.length).toBe('Razmišljam'.length + 1);
  });

  it('svaki korak je prefiks prethodnog (tekst raste, ne mijenja se unazad)', () => {
    const steps = typewriterSteps('Provjeravam kalendar');
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].startsWith(steps[i - 1])).toBe(true);
    }
  });

  it('dijakritici i slova sa kvačicama ostaju cijela', () => {
    expect(typewriterSteps('Pretražujem')).toContain('Pretraž');
    expect(typewriterSteps('Pretražujem').at(-1)).toBe('Pretražujem');
  });

  it('brzina je 30 do 40 ms po slovu', () => {
    expect(TYPE_MS).toBeGreaterThanOrEqual(30);
    expect(TYPE_MS).toBeLessThanOrEqual(40);
  });
});

describe('typewriterText', () => {
  it('po koraku vraća prikazani dio, a iza kraja ostaje pun tekst', () => {
    expect(typewriterText('Radim', 0, false)).toBe('');
    expect(typewriterText('Radim', 2, false)).toBe('Ra');
    expect(typewriterText('Radim', 99, false)).toBe('Radim');
    expect(typewriterText('Radim', -3, false)).toBe('');
  });

  it('smanjeno kretanje: odmah pun tekst, bez ispisa', () => {
    expect(typewriterText('Razmišljam', 0, true)).toBe('Razmišljam');
    expect(typewriterText('Razmišljam', 3, true)).toBe('Razmišljam');
  });
});

describe('statusni tekstovi nemaju završne tačkice (tačkice su animirane)', () => {
  const locales = { bs, en, it: itLocale, de } as Record<string, Record<string, unknown>>;
  const statusKeys = Object.keys(bs).filter((k) => k.startsWith('status'));

  it('ima statusnih ključeva', () => {
    expect(statusKeys.length).toBeGreaterThanOrEqual(11);
  });

  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: nijedan status ne završava se tačkama`, () => {
      for (const key of statusKeys) {
        const value = dict[key];
        expect(typeof value).toBe('string');
        expect(String(value)).not.toMatch(/[….]$/);
      }
    });
  }
});
