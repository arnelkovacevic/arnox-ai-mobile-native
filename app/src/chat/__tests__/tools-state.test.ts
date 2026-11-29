/** @jest-environment node */
import {
  buildToolRequest,
  activeToolNames,
  defaultMasterOn,
  showThinkingSection,
  thinkingEffective,
  toolRows,
  toolsButtonLabel,
  webNote,
  WEB_ALWAYS_NOTE,
} from '@/chat/tools-state';

describe('glavni prekidač alata', () => {
  it('isključen glavni prekidač čini ostale prekidače sivim i ne šalje nijedan alat', () => {
    const rows = toolRows(false, true, []);
    const enabledRows = rows.filter((r) => !r.comingSoon);
    expect(enabledRows.every((r) => r.disabled)).toBe(true);
    expect(activeToolNames(false, true, [])).toEqual([]);
  });

  it('uključen glavni prekidač šalje uključene alate; isključen pojedinačni alat se ne šalje', () => {
    expect(activeToolNames(true, true, [])).toEqual(['now', 'calc']);
    expect(activeToolNames(true, true, ['calc'])).toEqual(['now']);
  });
});

describe('pretraga na webu (način po razgovoru)', () => {
  it('podrazumijevano isključena: ne šalje se modelu', () => {
    const web = toolRows(true, true, []).find((r) => r.key === 'web');
    expect(web?.comingSoon).toBe(false);
    expect(web?.on).toBe(false);
    expect(activeToolNames(true, true, []).includes('web_search')).toBe(false);
  });

  it('auto i uvijek šalju web_search serveru', () => {
    expect(activeToolNames(true, true, [], 'auto')).toEqual(['now', 'calc', 'web_search']);
    expect(activeToolNames(true, true, [], 'always')).toEqual(['now', 'calc', 'web_search']);
    expect(buildToolRequest(true, true, [], 'auto').enabledTools).toContain('web_search');
  });

  it('isključen glavni prekidač: pretraga se ne šalje ni na uvijek', () => {
    expect(activeToolNames(false, true, [], 'always')).toEqual([]);
    expect(buildToolRequest(false, true, [], 'always')).toEqual({ tools: false, enabledTools: [] });
  });

  it('uputa modelu postoji samo za način uvijek, i samo kad je alat aktivan', () => {
    expect(webNote(true, true, 'always')).toBe(WEB_ALWAYS_NOTE);
    expect(webNote(true, true, 'auto')).toBeNull();
    expect(webNote(true, true, 'off')).toBeNull();
    expect(webNote(false, true, 'always')).toBeNull();
  });

  it('pretraga isključena pa uključena mijenja red alata', () => {
    const web = toolRows(true, true, [], 'auto').find((r) => r.key === 'web');
    expect(web?.on).toBe(true);
    expect(web?.disabled).toBe(false);
  });
});

describe('zadano stanje zavisi od podrške modela', () => {
  it('model sa alatima: glavni prekidač uključen za novi razgovor', () => {
    expect(defaultMasterOn(true)).toBe(true);
  });

  it('model bez alata: isključen i onemogućen, bez obzira na ranije stanje', () => {
    expect(defaultMasterOn(false)).toBe(false);
    expect(activeToolNames(true, false, [])).toEqual([]);
    expect(toolRows(true, false, []).filter((r) => !r.comingSoon).every((r) => r.disabled)).toBe(true);
  });
});

describe('dugme Alati u donjem redu', () => {
  it('bez uključenih alata: "Alati"; inače broj uključenih', () => {
    expect(toolsButtonLabel('Alati', false, true, [])).toBe('Alati');
    expect(toolsButtonLabel('Alati', true, true, [])).toBe('Alati (2)');
    expect(toolsButtonLabel('Alati', true, true, ['now'])).toBe('Alati (1)');
  });
});

describe('razmišljanje', () => {
  it('sekcija se prikazuje samo za model koji podržava razmišljanje', () => {
    expect(showThinkingSection(true)).toBe(true);
    expect(showThinkingSection(false)).toBe(false);
    expect(thinkingEffective(true, false)).toBe(false);
    expect(thinkingEffective(true, true)).toBe(true);
  });
});

describe('zahtjev ka serveru (buildToolRequest)', () => {
  it('zahtjev sadrži samo uključene alate', () => {
    expect(buildToolRequest(true, true, [])).toEqual({ tools: true, enabledTools: ['now', 'calc'] });
    expect(buildToolRequest(true, true, ['calc'])).toEqual({ tools: true, enabledTools: ['now'] });
  });

  it('isključen glavni prekidač: tools false i prazna lista', () => {
    expect(buildToolRequest(false, true, [])).toEqual({ tools: false, enabledTools: [] });
  });

  it('svi alati isključeni: tools false', () => {
    expect(buildToolRequest(true, true, ['now', 'calc'])).toEqual({ tools: false, enabledTools: [] });
  });

  it('pretraga na webu se ne šalje dok je isključena', () => {
    expect(buildToolRequest(true, true, []).enabledTools).not.toContain('web_search');
  });
});

