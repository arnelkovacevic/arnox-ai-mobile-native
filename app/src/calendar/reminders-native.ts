// Podsjetnici na telefonu. iOS: prave podsjetnike aplikacije Promemoria (EKReminder). Android nema zasebnu
// aplikaciju za podsjetnike, pa se koristi lokalni kalendar "Podsjetnici" (događaj s obavijesti u roku).
// Dozvole: iOS traži dozvolu za Podsjetnike; Android koristi dozvolu za kalendar.
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import type { PhoneCalendar } from '@/calendar/bridge-logic';
import type { PhoneReminder } from '@/calendar/reminders-logic';
import type { CalendarAccess } from '@/calendar/native';

// Naziv lokalnog kalendara na Androidu i izvora kojem pripada.
export const ANDROID_LIST_TITLE = 'Podsjetnici';
const ANDROID_SOURCE = 'ArnoxAI';
// Trajanje događaja na Androidu (podsjetnik nema trajanje): 15 min od roka.
const ANDROID_DURATION_MS = 15 * 60 * 1000;

function toAccess(status: string): CalendarAccess {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export async function remindersAccess(): Promise<CalendarAccess> {
  const res = Platform.OS === 'ios' ? await Calendar.getRemindersPermissionsAsync() : await Calendar.getCalendarPermissionsAsync();
  return toAccess(res.status);
}

export async function requestRemindersAccess(): Promise<CalendarAccess> {
  const res = Platform.OS === 'ios' ? await Calendar.requestRemindersPermissionsAsync() : await Calendar.requestCalendarPermissionsAsync();
  return toAccess(res.status);
}

// Android: lokalni kalendar "Podsjetnici", kreira se pri prvoj potrebi.
async function ensureAndroidList(): Promise<PhoneCalendar> {
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const found = cals.find((c) => c.title === ANDROID_LIST_TITLE && c.source?.name === ANDROID_SOURCE);
  if (found) return { id: found.id, title: found.title, sourceName: ANDROID_SOURCE, allowsModifications: true };
  const id = await Calendar.createCalendarAsync({
    title: ANDROID_LIST_TITLE,
    name: ANDROID_LIST_TITLE,
    color: '#4A90E2',
    entityType: Calendar.EntityTypes.EVENT,
    source: { isLocalAccount: true, name: ANDROID_SOURCE, type: 'LOCAL' },
    ownerAccount: ANDROID_SOURCE,
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
  });
  return { id, title: ANDROID_LIST_TITLE, sourceName: ANDROID_SOURCE, allowsModifications: true };
}

// Liste podsjetnika s telefona (iOS) ili jedina lista (Android).
export async function listReminderLists(): Promise<PhoneCalendar[]> {
  if (Platform.OS !== 'ios') return [await ensureAndroidList()];
  const lists = await Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER);
  return lists.map((c) => ({
    id: c.id,
    title: c.title,
    sourceName: c.source?.name ?? '',
    allowsModifications: c.allowsModifications,
  }));
}

// Nedovršeni podsjetnici čiji rok pada u raspon, po listama.
export async function fetchReminders(listIds: string[], from: Date, to: Date): Promise<PhoneReminder[]> {
  if (Platform.OS === 'ios') {
    const rems = await Calendar.getRemindersAsync(listIds, Calendar.ReminderStatus.INCOMPLETE, from, to);
    return rems.map((r) => ({ title: r.title ?? '', due: r.dueDate ?? null, listId: r.calendarId ?? '' }));
  }
  const events = await Calendar.getEventsAsync(listIds, from, to);
  return events.map((e) => ({ title: e.title, due: e.startDate, listId: e.calendarId }));
}

// Upis podsjetnika: iOS kao pravi podsjetnik; Android kao događaj s obavijestima u roku.
export async function createReminderOnPhone(listId: string, details: { title: string; due: Date; alarms: { relativeOffset: number }[] }): Promise<string> {
  if (Platform.OS === 'ios') {
    return Calendar.createReminderAsync(listId, { title: details.title, dueDate: details.due, alarms: details.alarms });
  }
  return Calendar.createEventAsync(listId, {
    title: details.title,
    startDate: details.due,
    endDate: new Date(details.due.getTime() + ANDROID_DURATION_MS),
    allDay: false,
    alarms: details.alarms,
  });
}
