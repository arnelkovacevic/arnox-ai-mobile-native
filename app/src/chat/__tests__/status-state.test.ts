// Statusna linija: oblik događaja, ključevi prijevoda i prelazi stanja (razmišlja -> alat -> razmišlja -> tekst).
import { parseStatusPayload, statusTextKey, STATUS_CATEGORIES } from '@/chat/status-state';

describe('parseStatusPayload', () => {
  it('prihvata razmišljanje i kategoriju alata', () => {
    expect(parseStatusPayload({ type: 'status', kind: 'thinking' })).toEqual({ kind: 'thinking' });
    expect(parseStatusPayload({ type: 'status', kind: 'tool', category: 'calendar' })).toEqual({ kind: 'tool', category: 'calendar' });
  });

  it('odbija naziv alata umjesto kategorije, nepoznat oblik i null', () => {
    expect(parseStatusPayload({ kind: 'tool', category: 'list_events' })).toBeNull();
    expect(parseStatusPayload({ kind: 'nešto' })).toBeNull();
    expect(parseStatusPayload(null)).toBeNull();
    expect(parseStatusPayload('tekst')).toBeNull();
  });
});

describe('statusTextKey', () => {
  it('bez stanja i za razmišljanje: "Razmišljam"', () => {
    expect(statusTextKey(null)).toBe('statusThinking');
    expect(statusTextKey({ kind: 'thinking' })).toBe('statusThinking');
  });

  it('svaka kategorija ima svoj ključ prijevoda', () => {
    const keys = STATUS_CATEGORIES.map((c) => statusTextKey({ kind: 'tool', category: c }));
    expect(new Set(keys).size).toBe(STATUS_CATEGORIES.length);
    expect(statusTextKey({ kind: 'tool', category: 'web' })).toBe('statusWeb');
    expect(statusTextKey({ kind: 'tool', category: 'excel' })).toBe('statusExcel');
  });
});

describe('prelazi stanja', () => {
  it('razmišlja -> alat -> razmišlja, pa tekst briše liniju', () => {
    const events: unknown[] = [
      { type: 'status', kind: 'thinking' },
      { type: 'status', kind: 'tool', category: 'time' },
      { type: 'status', kind: 'thinking' },
    ];
    const shown = events.map((ev) => statusTextKey(parseStatusPayload(ev)));
    expect(shown).toEqual(['statusThinking', 'statusTime', 'statusThinking']);
    // Prvi token odgovora: stanje se čisti (null), pa linija nestaje.
    expect(statusTextKey(null)).toBe('statusThinking');
  });
});
