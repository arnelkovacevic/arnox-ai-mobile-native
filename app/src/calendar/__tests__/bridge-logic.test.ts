// Obrada zahtjeva kalendara na telefonu: dozvola "Nikad", raspon, isključeni kalendari, ograničenja i siguran oblik.
import { answerCreateEvent, answerListEvents, includedCalendarIds, isExcluded, MAX_EVENTS, toSafeEvent, type HandlerDeps, type PhoneCalendar, type PhoneEvent } from '@/calendar/bridge-logic';

const CALS: PhoneCalendar[] = [
  { id: 'g1', title: 'Holidays in Italy', sourceName: 'Gmail' },
  { id: 'g2', title: 'you@example.com', sourceName: 'Gmail' },
  { id: 'o1', title: 'Compleanni', sourceName: '' },
];
const FROM = '2026-12-01T00:00:00+01:00';
const TO = '2026-12-03T00:00:00+01:00';

function deps(overrides: Partial<HandlerDeps> = {}, events: PhoneEvent[] = []): HandlerDeps & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    readMode: async () => 'always',
    exclude: async () => [],
    listCalendars: async () => CALS,
    getEvents: async (ids) => {
      calls.push(ids);
      return events;
    },
    calls,
    ...overrides,
  };
}

describe('isključeni kalendari', () => {
  it('isključen je samo kalendar čiji se nalog i naziv poklapaju', () => {
    const ex = [{ account_name: 'Gmail', calendar_name: 'Holidays in Italy' }];
    expect(isExcluded(CALS[0], ex)).toBe(true);
    expect(isExcluded(CALS[1], ex)).toBe(false);
    expect(includedCalendarIds(CALS, ex)).toEqual(['g2', 'o1']);
  });
});

describe('answerListEvents', () => {
  it('dozvola "Nikad": nema čitanja, odgovor je greška', async () => {
    const d = deps({ readMode: async () => 'never' });
    expect(await answerListEvents({ from: FROM, to: TO }, d)).toEqual({ ok: false, error: 'čitanje kalendara je isključeno' });
    expect(d.calls).toHaveLength(0);
  });

  it('loš raspon i raspon preko 31 dan se odbijaju bez čitanja', async () => {
    const d = deps();
    expect((await answerListEvents({ from: TO, to: FROM }, d)).ok).toBe(false);
    expect((await answerListEvents({ from: '2026-01-01T00:00:00Z', to: '2026-03-01T00:00:00Z' }, d)).ok).toBe(false);
    expect(d.calls).toHaveLength(0);
  });

  it('čita samo uključene kalendare', async () => {
    const d = deps({ exclude: async () => [{ account_name: 'Gmail', calendar_name: 'Holidays in Italy' }] });
    await answerListEvents({ from: FROM, to: TO }, d);
    expect(d.calls).toEqual([['g2', 'o1']]);
  });

  it('bez uključenih kalendara: prazan rezultat bez čitanja', async () => {
    const d = deps({ listCalendars: async () => [] });
    expect(await answerListEvents({ from: FROM, to: TO }, d)).toEqual({ ok: true, events: [] });
    expect(d.calls).toHaveLength(0);
  });

  it('vraća samo dozvoljena polja (bez bilješki, pozvanih i lokacije)', async () => {
    const raw = [
      {
        title: 'Sastanak',
        startDate: '2026-12-01T10:00:00Z',
        endDate: '2026-12-01T11:00:00Z',
        allDay: false,
        calendarId: 'g2',
        notes: 'tajno',
        location: 'Kuća',
        attendees: ['x'],
      } as unknown as PhoneEvent,
    ];
    const r = await answerListEvents({ from: FROM, to: TO }, deps({}, raw));
    expect(r).toEqual({
      ok: true,
      events: [{ title: 'Sastanak', start: '2026-12-01T10:00:00.000Z', end: '2026-12-01T11:00:00.000Z', allDay: false, calendar: 'you@example.com' }],
    });
  });

  it('ograničava broj događaja', async () => {
    const many = Array.from({ length: MAX_EVENTS + 10 }, (_, i) => ({
      title: `E${i}`,
      startDate: new Date(Date.parse(FROM) + i * 60000).toISOString(),
      endDate: new Date(Date.parse(FROM) + i * 60000 + 1000).toISOString(),
      allDay: false,
      calendarId: 'g2',
    }));
    const r = await answerListEvents({ from: FROM, to: TO }, deps({}, many));
    expect(r.ok && 'events' in r && r.events.length).toBe(MAX_EVENTS);
  });
});

describe('toSafeEvent', () => {
  it('neispravan datum se odbacuje', () => {
    expect(toSafeEvent({ title: 'x', startDate: 'nije datum', endDate: 'nije datum', allDay: false, calendarId: 'g2' }, new Map())).toBeNull();
  });
});

describe('answerCreateEvent (upis na telefonu)', () => {
  const WRITABLE: PhoneCalendar[] = [
    { id: 'g1', title: 'Holidays in Italy', sourceName: 'Gmail', allowsModifications: false },
    { id: 'g2', title: 'you@example.com', sourceName: 'Gmail', allowsModifications: true },
    { id: 'o1', title: 'Compleanni', sourceName: '', allowsModifications: true },
  ];
  const params = { title: 'Sastanak', start: '2026-12-02T10:00:00+01:00', end: '2026-12-02T11:00:00+01:00', allDay: false, alarms: [-30, 0], write: null };

  function create(mode: 'never' | 'ask' | 'always' = 'always') {
    const calls: { id: string; details: { alarms: { relativeOffset: number }[]; title: string } }[] = [];
    const deps = {
      writeMode: async () => mode,
      listCalendars: async () => WRITABLE,
      createEvent: async (id: string, details: { alarms: { relativeOffset: number }[]; title: string }) => {
        calls.push({ id, details });
        return 'evt-1';
      },
    };
    return { deps, calls };
  }

  it('dozvola "Nikad": nema upisa', async () => {
    const { deps, calls } = create('never');
    expect((await answerCreateEvent(params, deps)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('bez izabranog kalendara: Gmail koji se može mijenjati; podsjetnici 30 min prije i na početku', async () => {
    const { deps, calls } = create();
    const r = await answerCreateEvent(params, deps);
    expect(r.ok).toBe(true);
    expect(calls[0].id).toBe('g2');
    expect(calls[0].details.alarms).toEqual([{ relativeOffset: -30 }, { relativeOffset: 0 }]);
  });

  it('izabrani kalendar za pisanje se poštuje; kalendar koji se ne može mijenjati se ne bira', async () => {
    const { deps, calls } = create();
    await answerCreateEvent({ ...params, write: { account_name: '', calendar_name: 'Compleanni' } }, deps);
    expect(calls[0].id).toBe('o1');
    const bad = await answerCreateEvent({ ...params, write: { account_name: 'Gmail', calendar_name: 'Holidays in Italy' } }, deps);
    expect(bad.ok).toBe(true);
    expect(calls[calls.length - 1].id).toBe('g2');
  });

  it('loš naslov i kraj prije početka se odbijaju', async () => {
    const { deps, calls } = create();
    expect((await answerCreateEvent({ ...params, title: '  ' }, deps)).ok).toBe(false);
    expect((await answerCreateEvent({ ...params, end: '2026-12-02T09:00:00+01:00' }, deps)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
