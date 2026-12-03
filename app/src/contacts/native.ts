// Kontakti na telefonu (iOS i Android). Na webu nema kontakata. Dozvola je sistemska: traži se pri otvaranju ekrana
// Kontakti ili pri prvom zahtjevu. Čitanje je samo po imenu, bez pisanja.
import { Platform } from 'react-native';
import * as Contacts from 'expo-contacts/legacy';
import type { CalendarAccess } from '@/calendar/native';
import type { PhoneContact } from '@/contacts/bridge-logic';

function toAccess(status: string): CalendarAccess {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export async function contactsAccess(): Promise<CalendarAccess> {
  if (Platform.OS === 'web') return 'denied';
  return toAccess((await Contacts.getPermissionsAsync()).status);
}

export async function requestContactsAccess(): Promise<CalendarAccess> {
  if (Platform.OS === 'web') return 'denied';
  return toAccess((await Contacts.requestPermissionsAsync()).status);
}

// Pretraga po imenu, najviše 50 kontakata. Vraća samo ime, telefone i e-mail.
export async function searchPhoneContacts(query: string): Promise<PhoneContact[]> {
  const res = await Contacts.getContactsAsync({
    name: query,
    pageSize: 50,
    fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails],
  });
  return res.data.map((c) => ({ name: c.name, phoneNumbers: c.phoneNumbers, emails: c.emails }));
}
