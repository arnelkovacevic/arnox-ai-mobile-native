// Alati isključeni u postavkama: zaključani u meniju "+" i isključeni, bez obzira na razgovor.
import { lockedToolsFromSettings, toolRows } from '@/chat/tools-state';

const ALL_ON = { web_access: 'ask', now_enabled: true, calc_enabled: true, attachments_enabled: true };

describe('lockedToolsFromSettings', () => {
  it('bez postavki nema zaključanih alata; uključeni alati nisu zaključani', () => {
    expect(lockedToolsFromSettings(null)).toEqual([]);
    expect(lockedToolsFromSettings(ALL_ON)).toEqual([]);
  });

  it('isključeni alati i web "nikad" su zaključani', () => {
    expect(lockedToolsFromSettings({ ...ALL_ON, now_enabled: false, web_access: 'never' })).toEqual(['now', 'web']);
    expect(lockedToolsFromSettings({ ...ALL_ON, calc_enabled: false, attachments_enabled: false })).toEqual(['calc', 'attach']);
  });
});

describe('toolRows sa zaključanim alatima', () => {
  it('zaključan alat je isključen i onemogućen, čak i kad je razgovor uključio', () => {
    const rows = toolRows(true, true, [], 'auto', ['now']);
    const now = rows.find((r) => r.key === 'now');
    expect(now?.on).toBe(false);
    expect(now?.disabled).toBe(true);
    const calc = rows.find((r) => r.key === 'calc');
    expect(calc?.disabled).toBe(false);
  });
});
