// Čista logika obrade zahtjeva "search_contacts" na telefonu (bez native modula, testira se u Jestu).
// Telefon poštuje dozvolu za čitanje PRIJE nego što išta vrati. Vraća se samo: ime, telefoni i e-mail adrese.
// Bilješke, adrese, slike i ostala polja se ne čitaju ni ne šalju.

export const MAX_QUERY_CHARS = 100;
export const MAX_CONTACTS = 50;
export const MAX_PER_CONTACT = 10;
const FIELD_MAX = 200;

export type ContactsReadMode = 'never' | 'ask' | 'always';

// Kontakt kakav vraća telefon (samo polja koja tražimo).
export interface PhoneContact {
  name?: string;
  phoneNumbers?: { number?: string }[];
  emails?: { email?: string }[];
}

export interface SafeContact {
  name: string;
  phones: string[];
  emails: string[];
}

export type ContactsAnswer = { ok: true; contacts: SafeContact[] } | { ok: false; error: string };

export interface ContactsDeps {
  readMode(): Promise<ContactsReadMode>;
  // Dozvola za kontakte na telefonu (sistemska dozvola, ne postavka aplikacije).
  hasAccess(): Promise<boolean>;
  search(query: string): Promise<PhoneContact[]>;
}

// Siguran oblik kontakta: samo dozvoljena polja, tekst ograničen, prazna polja izbačena.
export function toSafeContact(c: PhoneContact): SafeContact | null {
  const name = String(c.name ?? '').trim().slice(0, FIELD_MAX);
  const phones = (c.phoneNumbers ?? [])
    .map((p) => String(p.number ?? '').trim().slice(0, FIELD_MAX))
    .filter((s) => s.length > 0)
    .slice(0, MAX_PER_CONTACT);
  const emails = (c.emails ?? [])
    .map((e) => String(e.email ?? '').trim().slice(0, FIELD_MAX))
    .filter((s) => s.length > 0)
    .slice(0, MAX_PER_CONTACT);
  if (name.length === 0 && phones.length === 0 && emails.length === 0) return null;
  return { name, phones, emails };
}

export async function answerSearchContacts(params: Record<string, unknown>, deps: ContactsDeps): Promise<ContactsAnswer> {
  if ((await deps.readMode()) === 'never') return { ok: false, error: 'čitanje kontakata je isključeno' };
  if (!(await deps.hasAccess())) return { ok: false, error: 'nema dozvole za kontakte na telefonu' };
  const query = typeof params.query === 'string' ? params.query.trim() : '';
  if (query.length === 0 || query.length > MAX_QUERY_CHARS || /[\u0000-\u001f\u007f]/.test(query)) {
    return { ok: false, error: 'neispravan upit' };
  }
  const raw = await deps.search(query);
  const contacts: SafeContact[] = [];
  for (const c of raw.slice(0, MAX_CONTACTS)) {
    const safe = toSafeContact(c);
    if (safe) contacts.push(safe);
  }
  return { ok: true, contacts };
}
