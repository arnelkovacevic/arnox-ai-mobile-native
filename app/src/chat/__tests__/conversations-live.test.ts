/** @jest-environment node */
import { createConversation, deleteConversation, listConversations, renameConversation } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import { notifyConversationsChanged, subscribeConversations, getConversationsVersion } from '@/chat/conversationsStore';
import { loadConversationList } from '@/chat/use-conversations';

// Prijavljen korisnik (id 7), za učitavanje liste.
let mockOwner = 7;
jest.mock('@/storage/account', () => ({
  loadAccount: async () => ({ id: mockOwner, email: 'a@b.cc', isAdmin: false }),
}));

describe('obavještenja o promjenama razgovora', () => {
  it('pretplatnik se obavijesti pri svakoj promjeni, a odjavljeni ne', () => {
    const listener = jest.fn();
    const unsub = subscribeConversations(listener);
    const before = getConversationsVersion();
    notifyConversationsChanged();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getConversationsVersion()).toBe(before + 1);
    unsub();
    notifyConversationsChanged();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('lista se osvježava odmah posle promjene (podaci koje hook učitava)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    mockOwner = 7;
  });

  it('novi razgovor je u listi odmah, bez ponovnog montiranja', async () => {
    expect(await loadConversationList(db, '')).toEqual([]);
    await createConversation(db, 'Novi razgovor', 'm', null, '7');
    const list = await loadConversationList(db, '');
    expect(list.map((c) => c.title)).toEqual(['Novi razgovor']);
  });

  it('preimenovanje je odmah vidljivo u listi', async () => {
    const id = await createConversation(db, 'Stari', 'm', null, '7');
    await renameConversation(db, id, 'Novi naslov');
    expect((await loadConversationList(db, ''))[0].title).toBe('Novi naslov');
  });

  it('brisanje je odmah nestalo iz liste', async () => {
    const id = await createConversation(db, 'Za brisanje', 'm', null, '7');
    await deleteConversation(db, id);
    expect(await loadConversationList(db, '')).toEqual([]);
  });

  it('drugi korisnik ne vidi razgovore prethodnog (odjava / promjena naloga)', async () => {
    await createConversation(db, 'Tuđi', 'm', null, '7');
    mockOwner = 8;
    expect(await loadConversationList(db, '')).toEqual([]);
    expect(await listConversations(db, '8')).toEqual([]);
  });
});
