// Konektor Kalendar: grupisanje po nalogu, zadani kalendar za pisanje i oznaka nedostupnog kalendara.
import { defaultWriteCalendar, groupCalendars, isUnavailable, OTHER_GROUP, type CalendarItem } from '@/calendar/groups';

const CALS: CalendarItem[] = [
  { id: '1', title: 'Holidays in Italy', sourceName: 'Gmail', allowsModifications: false },
  { id: '2', title: 'you@example.com', sourceName: 'Gmail', allowsModifications: true },
  { id: '3', title: 'Compleanni', sourceName: '', allowsModifications: true },
  { id: '4', title: 'Radni', sourceName: 'iCloud', allowsModifications: true },
];

describe('groupCalendars', () => {
  it('grupiše po nalogu, nalozi po abecedi, "Other" na kraju, kalendari po naslovu', () => {
    const groups = groupCalendars(CALS);
    expect(groups.map((g) => g.key)).toEqual(['Gmail', 'iCloud', OTHER_GROUP]);
    expect(groups[0].items.map((i) => i.title)).toEqual(['Holidays in Italy', 'you@example.com']);
    expect(groups[2].items[0].title).toBe('Compleanni');
  });
});

describe('defaultWriteCalendar', () => {
  it('uzima Gmail kalendar u koji se može pisati', () => {
    expect(defaultWriteCalendar(CALS)?.id).toBe('2');
  });
  it('bez Gmaila uzima prvi u koji se može pisati, a null ako nema nijednog', () => {
    expect(defaultWriteCalendar(CALS.filter((c) => c.sourceName !== 'Gmail'))?.id).toBe('3');
    expect(defaultWriteCalendar([{ id: '9', title: 'Samo čitanje', sourceName: 'X', allowsModifications: false }])).toBeNull();
  });
});

describe('isUnavailable', () => {
  it('kalendar koji više nije na telefonu je nedostupan', () => {
    expect(isUnavailable('Holidays in Italy', 'Gmail', CALS)).toBe(false);
    expect(isUnavailable('Stari kalendar', 'Gmail', CALS)).toBe(true);
  });
});
