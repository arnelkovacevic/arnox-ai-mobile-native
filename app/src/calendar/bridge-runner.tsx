// Telefon odgovara na zahtjeve kalendara sa servera. Radi samo dok je aplikacija u prvom planu i korisnik
// je prijavljen. Događaji se ne spremaju: šalju se serveru samo kao odgovor na jedan zahtjev.
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as LegacyCalendar from 'expo-calendar/legacy';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getCalendarState } from '@/api/calendar';
import { pollBridgeRequests, postBridgeAnswer, type BridgeRequestIn } from '@/api/calendar-bridge';
import { answerCreateEvent, answerListEvents, answerOneEvent, type ExcludeItem, type HandlerDeps, type ReadMode } from '@/calendar/bridge-logic';
import { answerCreateReminder, answerListReminders } from '@/calendar/reminders-logic';
import { createReminderOnPhone, fetchReminders, listReminderLists } from '@/calendar/reminders-native';
import { getRemindersState } from '@/api/reminders';
import { listCalendars as listPhoneCalendars } from '@/calendar/native';
import { answerSearchContacts } from '@/contacts/bridge-logic';
import { contactsAccess, searchPhoneContacts } from '@/contacts/native';
import { getContactsState } from '@/api/contacts';
import { answerGetLocation } from '@/location/bridge-logic';
import { locationAccess, readPhonePosition } from '@/location/native';
import { getLocationState } from '@/api/location';

const RETRY_MS = 5000;

// Stvarna čitanja s telefona za jedan zahtjev. Postavke se čitaju sa servera pri svakom zahtjevu.
async function handleOne(req: BridgeRequestIn, url: string, token: string): Promise<void> {
  if (req.op === 'list_reminders' || req.op === 'create_reminder') {
    await handleReminder(req, url, token);
    return;
  }
  if (req.op === 'search_contacts') {
    await handleContacts(req, url, token);
    return;
  }
  if (req.op === 'get_location') {
    await handleLocation(url, token, req.id);
    return;
  }
  const state = await getCalendarState(url, token);
  if (req.op === 'create_event') {
    const createAnswer = await answerCreateEvent(req.params, {
      writeMode: async () => state.settings.write_mode as ReadMode,
      listCalendars: async () => {
        const list = await listPhoneCalendars();
        return list.map((c) => ({ id: c.id, title: c.title, sourceName: c.sourceName, allowsModifications: c.allowsModifications }));
      },
      createEvent: (calendarId, details) => LegacyCalendar.createEventAsync(calendarId, details),
    });
    await postBridgeAnswer(url, token, req.id, createAnswer);
    return;
  }
  if (req.op !== 'list_events' && req.op !== 'get_event' && req.op !== 'delete_event') {
    await postBridgeAnswer(url, token, req.id, { ok: false, error: 'nepoznat zahtjev' });
    return;
  }
  const readMode = state.settings.read_mode as ReadMode;
  const exclude: ExcludeItem[] = state.selection.filter((r) => !r.enabled).map((r) => ({ account_name: r.account_name, calendar_name: r.calendar_name }));
  const deps: HandlerDeps = {
    readMode: async () => readMode,
    exclude: async () => exclude,
    listCalendars: async () => {
      const list = await listPhoneCalendars();
      return list.map((c) => ({ id: c.id, title: c.title, sourceName: c.sourceName, allowsModifications: c.allowsModifications }));
    },
    getEvents: async (ids, from, to) =>
      (await LegacyCalendar.getEventsAsync(ids, from, to)).map((e) => ({
        id: e.id,
        title: e.title,
        startDate: e.startDate,
        endDate: e.endDate,
        allDay: e.allDay,
        calendarId: e.calendarId,
        recurring: Boolean(e.recurrenceRule?.frequency),
      })),
  };
  if (req.op === 'list_events') {
    await postBridgeAnswer(url, token, req.id, await answerListEvents(req.params, deps));
    return;
  }
  const answer = await answerOneEvent(
    req.params,
    {
      ...deps,
      deleteMode: async () => (state.settings.delete_mode ?? 'never') as ReadMode,
      // Početak termina ide SAMO za ponavljajući događaj, kao broj (ms): nativni modul ne prihvata JS Date
      // (tada brisanje pukne i odgovor nikad ne stigne). Obični događaj se briše cijeli.
      deleteEvent: (event) =>
        LegacyCalendar.deleteEventAsync(event.id, {
          futureEvents: false,
          // Tipovi biblioteke kažu string ili Date, ali nativni modul prima broj (milisekunde).
          ...(event.recurring ? { instanceStartDate: new Date(event.startDate).getTime() as unknown as Date } : {}),
        }),
    },
    req.op === 'delete_event'
  );
  await postBridgeAnswer(url, token, req.id, answer);
}

// Podsjetnici: postavke se čitaju sa servera pri svakom zahtjevu, kao kod kalendara.
async function handleReminder(req: BridgeRequestIn, url: string, token: string): Promise<void> {
  const settings = await getRemindersState(url, token);
  const lists = async () =>
    (await listReminderLists()).map((c) => ({ id: c.id, title: c.title, sourceName: c.sourceName, allowsModifications: c.allowsModifications }));
  if (req.op === 'create_reminder') {
    const answer = await answerCreateReminder(req.params, {
      writeMode: async () => settings.write_mode as ReadMode,
      lists,
      createReminder: createReminderOnPhone,
    });
    await postBridgeAnswer(url, token, req.id, answer);
    return;
  }
  const answer = await answerListReminders(req.params, {
    readMode: async () => settings.read_mode as ReadMode,
    lists,
    fetch: fetchReminders,
  });
  await postBridgeAnswer(url, token, req.id, answer);
}

// Kontakti: postavka čitanja se čita sa servera pri svakom zahtjevu; dozvola za kontakte je na telefonu.
async function handleContacts(req: BridgeRequestIn, url: string, token: string): Promise<void> {
  const settings = await getContactsState(url, token);
  const answer = await answerSearchContacts(req.params, {
    readMode: async () => settings.read_mode,
    hasAccess: async () => (await contactsAccess()) === 'granted',
    search: searchPhoneContacts,
  });
  await postBridgeAnswer(url, token, req.id, answer);
}

// Pozicija: postavka čitanja se čita sa servera pri svakom zahtjevu; dozvola za lokaciju je na telefonu.
async function handleLocation(url: string, token: string, id: string): Promise<void> {
  const settings = await getLocationState(url, token);
  const answer = await answerGetLocation({
    readMode: async () => settings.read_mode,
    hasAccess: async () => (await locationAccess()) === 'granted',
    getPosition: readPhonePosition,
  });
  await postBridgeAnswer(url, token, id, answer);
}

// Pokreće petlju: čeka zahtjeve (dugi poziv), odgovara na njih, pa ponovo čeka. Zaustavlja se pri izlasku iz aplikacije.
export function CalendarBridgeRunner() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = false;
    let stopped = false;

    const loop = async () => {
      while (!stopped && active) {
        const url = getServerUrl();
        const token = await loadToken().catch(() => null);
        if (!url || !token) {
          await new Promise((r) => setTimeout(r, RETRY_MS));
          continue;
        }
        try {
          const requests = await pollBridgeRequests(url, token);
          for (const req of requests) {
            if (stopped || !active) break;
            // Greška pri obradi se javlja serveru odmah (bez čekanja isteka). Sadržaj se ne šalje u dnevnik.
            try {
              await handleOne(req, url, token);
            } catch {
              await postBridgeAnswer(url, token, req.id, { ok: false, error: 'phone_failed' }).catch(() => undefined);
            }
          }
        } catch {
          // Bez veze ili greška: čeka se pa se pokušava ponovo. Nikad se ne šalje sadržaj u dnevnik.
          await new Promise((r) => setTimeout(r, RETRY_MS));
        }
      }
    };

    const sub = AppState.addEventListener('change', (state) => {
      const next = state === 'active';
      if (next && !active) {
        active = true;
        void loop();
      }
      if (!next) active = false;
    });
    if (AppState.currentState === 'active') {
      active = true;
      void loop();
    }
    return () => {
      stopped = true;
      active = false;
      sub.remove();
    };
  }, []);
  return null;
}
