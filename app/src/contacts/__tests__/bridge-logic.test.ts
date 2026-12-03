// Kontakti na telefonu: dozvola, čišćenje polja i granice. Telefon je simuliran.
import { answerSearchContacts, toSafeContact, MAX_CONTACTS, MAX_PER_CONTACT, MAX_QUERY_CHARS, type ContactsReadMode, type PhoneContact } from '../bridge-logic';

function deps(mode: ContactsReadMode, access: boolean, contacts: PhoneContact[] = []) {
  const searched: string[] = [];
  return {
    searched,
    d: {
      readMode: async () => mode,
      hasAccess: async () => access,
      search: async (q: string) => {
        searched.push(q);
        return contacts;
      },
    },
  };
}

test('čitanje isključeno: nema pretrage, odgovor je greška', async () => {
  const { searched, d } = deps('never', true);
  const res = await answerSearchContacts({ query: 'Amra' }, d);
  expect(res.ok).toBe(false);
  expect(searched).toHaveLength(0);
});

test('bez sistemske dozvole: greška, nema pretrage', async () => {
  const { searched, d } = deps('always', false);
  const res = await answerSearchContacts({ query: 'Amra' }, d);
  expect(res.ok).toBe(false);
  expect(res.ok === false && res.error).toMatch(/dozvole/);
  expect(searched).toHaveLength(0);
});

test('neispravan upit se odbija bez pretrage', async () => {
  const { searched, d } = deps('always', true);
  expect((await answerSearchContacts({}, d)).ok).toBe(false);
  expect((await answerSearchContacts({ query: '   ' }, d)).ok).toBe(false);
  expect((await answerSearchContacts({ query: 'x'.repeat(MAX_QUERY_CHARS + 1) }, d)).ok).toBe(false);
  expect((await answerSearchContacts({ query: 'a\u0000b' }, d)).ok).toBe(false);
  expect(searched).toHaveLength(0);
});

test('odgovor sadrži samo ime, telefone i e-mail; prazna polja se izbacuju', () => {
  const contact = {
    name: '  Amra Tajna  ',
    phoneNumbers: [{ number: '+38761000111' }, { number: '   ' }, {}],
    emails: [{ email: 'amra@example.ba' }],
    note: 'tajno',
  };
  // Bilješka se ne prenosi: toSafeContact vraća samo tri polja.
  expect(toSafeContact(contact)).toEqual({ name: 'Amra Tajna', phones: ['+38761000111'], emails: ['amra@example.ba'] });
  expect(toSafeContact({ name: '', phoneNumbers: [], emails: [] })).toBeNull();
});

test('ograničenja: najviše 50 kontakata i 10 brojeva po kontaktu', async () => {
  const many: PhoneContact[] = Array.from({ length: 80 }, (_, i) => ({
    name: `Osoba ${i}`,
    phoneNumbers: Array.from({ length: 15 }, (_, j) => ({ number: `+387${i}${j}` })),
  }));
  const { d } = deps('always', true, many);
  const res = await answerSearchContacts({ query: 'Osoba' }, d);
  expect(res.ok).toBe(true);
  if (!res.ok) return;
  expect(res.contacts).toHaveLength(MAX_CONTACTS);
  expect(res.contacts[0].phones).toHaveLength(MAX_PER_CONTACT);
});

test('ispravan upit ide na pretragu sa očišćenim tekstom', async () => {
  const { searched, d } = deps('ask', true, [{ name: 'Amra' }]);
  const res = await answerSearchContacts({ query: '  Amra  ' }, d);
  expect(res.ok).toBe(true);
  expect(searched).toEqual(['Amra']);
});
