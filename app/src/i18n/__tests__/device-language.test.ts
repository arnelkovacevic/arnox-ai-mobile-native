// Jezik telefona: bosanski/hrvatski/srpski -> bs; it, de, en svoj jezik; ostalo -> en.
import { languageFromDevice, serverLanguageApplies } from '@/i18n/device-language';

describe('serverLanguageApplies', () => {
  it('bez ručnog izbora (flag nije postavljen) jezik sa servera se ne primjenjuje', () => {
    expect(serverLanguageApplies(false)).toBe(false);
  });

  it('nakon ručnog izbora (flag postavljen) jezik sa servera se primjenjuje', () => {
    expect(serverLanguageApplies(true)).toBe(true);
  });
});

describe('languageFromDevice', () => {
  it('bosanski, hrvatski i srpski idu na bosanski', () => {
    expect(languageFromDevice('bs')).toBe('bs');
    expect(languageFromDevice('hr')).toBe('bs');
    expect(languageFromDevice('sr')).toBe('bs');
  });

  it('italijanski, njemački i engleski idu na svoj jezik', () => {
    expect(languageFromDevice('it')).toBe('it');
    expect(languageFromDevice('de')).toBe('de');
    expect(languageFromDevice('en')).toBe('en');
  });

  it('francuski i ostali jezici idu na engleski', () => {
    expect(languageFromDevice('fr')).toBe('en');
    expect(languageFromDevice('ja')).toBe('en');
  });

  it('nepoznat ili nepostojeći jezik uređaja ide na engleski', () => {
    expect(languageFromDevice(null)).toBe('en');
    expect(languageFromDevice(undefined)).toBe('en');
    expect(languageFromDevice('')).toBe('en');
  });

  it('velika slova se prihvataju', () => {
    expect(languageFromDevice('IT')).toBe('it');
  });
});
