// Pristup kalendaru telefona (iOS EventKit, Android CalendarContract) kroz expo-calendar.
// Događaji se čitaju i pišu samo na telefonu; ovdje se samo traže dozvole i listaju kalendari.
import * as Calendar from 'expo-calendar/legacy';
import type { CalendarItem } from '@/calendar/groups';

export type CalendarAccess = 'granted' | 'denied' | 'undetermined';

function toAccess(status: string): CalendarAccess {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export async function calendarAccess(): Promise<CalendarAccess> {
  const res = await Calendar.getCalendarPermissionsAsync();
  return toAccess(res.status);
}

export async function requestCalendarAccess(): Promise<CalendarAccess> {
  const res = await Calendar.requestCalendarPermissionsAsync();
  return toAccess(res.status);
}

// Svi kalendari događaja s telefona (uživo, bez keširanja).
export async function listCalendars(): Promise<CalendarItem[]> {
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  return cals.map((c) => ({
    id: c.id,
    title: c.title,
    sourceName: c.source?.name ?? '',
    allowsModifications: c.allowsModifications,
  }));
}
