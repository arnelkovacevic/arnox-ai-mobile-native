// Podsjetnici na telefonu: dozvola, raspon, sigurno polje i upis. Telefon je simuliran.
import { answerCreateReminder, answerListReminders } from '@/calendar/reminders-logic';
import type { PhoneCalendar } from '@/calendar/bridge-logic';

const FROM = '2026-12-01T00:00:00+01:00';
const TO = '2026-12-02T00:00:00+01:00';
const LISTS: PhoneCalendar[] = [
  { id: 'l1', title: 'Podsjetnici', sourceName: 'iCloud', allowsModifications: true },
  { id: 'l2', title: 'Kupovina', sourceName: 'iCloud', allowsModifications: false },
];

describe('answerListReminders', () => {
  const base = (mode: 'never' | 'always', raw: unknown[]) => ({
    readMode: async () => mode,
    lists: async () => LISTS,
    fetch: async () => raw as never,
  });

  it('čitanje isključeno: greška, bez poziva telefonu', async () => {
    const r = await answerListReminders({ from: FROM, to: TO }, base('never', []));
    expect(r.ok).toBe(false);
  });

  it('vraća samo naslov, rok i naziv liste; van raspona i bez roka se izostavlja', async () => {
    const raw = [
      { title: 'Kupi mlijeko', due: '2026-12-01T10:00:00+01:00', listId: 'l1', notes: 'tajno', url: 'x' },
      { title: 'Bez roka', due: null, listId: 'l1' },
      { title: 'Sutra', due: '2026-12-02T09:00:00+01:00', listId: 'l1' },
    ];
    const r = await answerListReminders({ from: FROM, to: TO }, base('always', raw));
    expect(r).toEqual({
      ok: true,
      reminders: [{ title: 'Kupi mlijeko', due: '2026-12-01T09:00:00.000Z', list: 'Podsjetnici' }],
    });
  });

  it('neispravan raspon se odbija', async () => {
    const r = await answerListReminders({ from: TO, to: FROM }, base('always', []));
    expect(r.ok).toBe(false);
  });

  it('bez lista na telefonu: prazna lista, nije greška', async () => {
    const r = await answerListReminders({ from: FROM, to: TO }, { readMode: async () => 'always', lists: async () => [], fetch: async () => [] });
    expect(r).toEqual({ ok: true, reminders: [] });
  });
});

describe('answerCreateReminder', () => {
  function deps(mode: 'never' | 'ask' | 'always') {
    const calls: { listId: string; title: string; due: Date; alarms: { relativeOffset: number }[] }[] = [];
    return {
      calls,
      deps: {
        writeMode: async () => mode,
        lists: async () => LISTS,
        createReminder: async (listId: string, d: { title: string; due: Date; alarms: { relativeOffset: number }[] }) => {
          calls.push({ listId, ...d });
          return 'rem-1';
        },
      },
    };
  }
  const params = { title: 'Pozovi majku', due: '2026-12-01T10:00:00+01:00', alarms: [-30, 0], write: null };

  it('dozvola "Nikad": nema upisa', async () => {
    const { deps: d, calls } = deps('never');
    expect((await answerCreateReminder(params, d)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('bez izabrane liste: prva koja se može mijenjati; podsjetnici se prosljeđuju', async () => {
    const { deps: d, calls } = deps('always');
    const r = await answerCreateReminder(params, d);
    expect(r.ok).toBe(true);
    expect(calls[0].listId).toBe('l1');
    expect(calls[0].alarms).toEqual([{ relativeOffset: -30 }, { relativeOffset: 0 }]);
    expect(calls[0].due.toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });

  it('izabrana lista se poštuje; lista koja se ne može mijenjati se ne bira', async () => {
    const { deps: d, calls } = deps('always');
    await answerCreateReminder({ ...params, write: { list_name: 'Kupovina' } }, d);
    expect(calls[0].listId).toBe('l1');
  });

  it('loš naslov ili rok se odbijaju bez upisa', async () => {
    const { deps: d, calls } = deps('always');
    expect((await answerCreateReminder({ ...params, title: '   ' }, d)).ok).toBe(false);
    expect((await answerCreateReminder({ ...params, due: 'sutra' }, d)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('odgovor ima oblik kreiranog zapisa', async () => {
    const { deps: d } = deps('always');
    const r = await answerCreateReminder(params, d);
    expect(r).toEqual({
      ok: true,
      created: { title: 'Pozovi majku', start: '2026-12-01T09:00:00.000Z', end: '2026-12-01T09:00:00.000Z', allDay: false, calendar: 'Podsjetnici' },
    });
  });
});
