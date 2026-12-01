// Čista logika konektora Kalendar (bez native modula, testira se u Jestu).
// Kalendari se grupišu po izvoru (nalogu) kao u podešavanjima telefona; kalendari bez izvora idu u "Other".

export interface CalendarItem {
  id: string;
  title: string;
  sourceName: string;
  allowsModifications: boolean;
}

export interface CalendarGroup {
  key: string;
  items: CalendarItem[];
}

export const OTHER_GROUP = 'Other';

// Grupe: nalozi (sa e-mailom ili imenom) prvo po abecedi, "Other" na kraju.
export function groupCalendars(items: CalendarItem[]): CalendarGroup[] {
  const map = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const key = it.sourceName.trim() || OTHER_GROUP;
    map.set(key, [...(map.get(key) ?? []), it]);
  }
  const keys = [...map.keys()].sort((a, b) => {
    if (a === OTHER_GROUP) return 1;
    if (b === OTHER_GROUP) return -1;
    return a.localeCompare(b);
  });
  return keys.map((key) => ({
    key,
    items: [...(map.get(key) ?? [])].sort((x, y) => x.title.localeCompare(y.title)),
  }));
}

// Zadani kalendar za pisanje: Gmail kalendar (ako postoji i u koji se može pisati), inače prvi koji se može mijenjati.
export function defaultWriteCalendar(items: CalendarItem[]): CalendarItem | null {
  const writable = items.filter((i) => i.allowsModifications);
  const gmail = writable.find((i) => i.sourceName.toLowerCase().includes('gmail') || i.title.toLowerCase().endsWith('@gmail.com'));
  return gmail ?? writable[0] ?? null;
}

// Kalendar iz izbora više nije na telefonu (npr. obrisan nalog): prikazuje se oznaka, ali se ne briše iz postavki.
export function isUnavailable(selectedTitle: string, sourceName: string, items: CalendarItem[]): boolean {
  return !items.some((i) => i.title === selectedTitle && i.sourceName === sourceName);
}
