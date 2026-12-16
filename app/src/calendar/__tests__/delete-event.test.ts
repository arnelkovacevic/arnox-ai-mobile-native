// Brisanje jednog događaja na telefonu: dozvole, podudaranje id-ja i početka, provjera nakon brisanja.
import { answerOneEvent, type DeleteDeps, type PhoneEvent } from '@/calendar/bridge-logic';

const START = '2026-12-17T09:00:00.000Z';
const EVENT: PhoneEvent = { id: 'ev-1', title: 'Zubar', startDate: START, endDate: '2026-12-17T10:00:00.000Z', allDay: false, calendarId: 'c1' };

function setup(over: Partial<DeleteDeps> = {}, writable = true) {
  let events = [EVENT];
  const deleted: string[] = [];
  const deps: DeleteDeps = {
    readMode: async () => 'always',
    deleteMode: async () => 'ask',
    exclude: async () => [],
    listCalendars: async () => [{ id: 'c1', title: 'Posao', sourceName: 'Gmail', allowsModifications: writable }],
    getEvents: async () => events,
    deleteEvent: async (e) => {
      deleted.push(e.id);
      events = [];
    },
    ...over,
  };
  return { deps, deleted };
}

const params = { id: 'ev-1', start: START };

describe('answerOneEvent', () => {
  it('pregled vraća događaj i ništa ne briše', async () => {
    const { deps, deleted } = setup();
    expect(await answerOneEvent(params, deps, false)).toMatchObject({ ok: true, events: [{ id: 'ev-1', title: 'Zubar', calendar: 'Posao' }] });
    expect(deleted).toEqual([]);
  });

  it('briše događaj', async () => {
    const { deps, deleted } = setup();
    expect((await answerOneEvent(params, deps, true)).ok).toBe(true);
    expect(deleted).toEqual(['ev-1']);
  });

  it('ne briše kad je dozvola "Nikad", čitanje isključeno ili kalendar samo za čitanje', async () => {
    for (const { deps, deleted } of [setup({ deleteMode: async () => 'never' }), setup({ readMode: async () => 'never' }), setup({}, false)]) {
      expect((await answerOneEvent(params, deps, true)).ok).toBe(false);
      expect(deleted).toEqual([]);
    }
  });

  it('pogrešan id ili drugi termin: ništa se ne briše', async () => {
    const { deps, deleted } = setup();
    expect((await answerOneEvent({ id: 'drugi', start: START }, deps, true)).ok).toBe(false);
    expect((await answerOneEvent({ id: 'ev-1', start: '2026-12-24T09:00:00.000Z' }, deps, true)).ok).toBe(false);
    expect(deleted).toEqual([]);
  });

  it('javlja grešku kad događaj i dalje postoji', async () => {
    const { deps } = setup({ deleteEvent: async () => {} });
    expect(await answerOneEvent(params, deps, true)).toEqual({ ok: false, error: 'događaj nije obrisan' });
  });
});
