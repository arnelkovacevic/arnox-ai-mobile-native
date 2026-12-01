/** @jest-environment node */
import { addMessage, createConversation, getConversationUuid, getLastUserMessageUuid, listConversations } from '@/db/conversations';
import { countPending, enqueueSync } from '@/db/sync-pending';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

const U1 = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const U2 = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

describe('UUID i red za čekanje (migracija v11)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('razgovor i poruka čuvaju UUID; razgovor iz prije faze 2 nema UUID', async () => {
    const conv = await createConversation(db, 'Novi', 'm', U1, 'u1');
    await addMessage(db, conv, 'user', 'zdravo', null, U2);
    expect(await getConversationUuid(db, conv)).toBe(U1);
    expect(await getLastUserMessageUuid(db, conv)).toBe(U2);
    const old = await createConversation(db, 'Stari', 'm', null, 'u1');
    expect(await getConversationUuid(db, old)).toBeNull();
  });

  it('red za čekanje prima neuspjele izmjene', async () => {
    expect(await countPending(db)).toBe(0);
    await enqueueSync(db, U1, 'put_conversation', { title: 'x' });
    await enqueueSync(db, U1, 'delete_conversation');
    expect(await countPending(db)).toBe(2);
  });

  it('lista razgovora i dalje radi sa UUID kolonom', async () => {
    await createConversation(db, 'A', 'm', U1, 'u1');
    expect((await listConversations(db, 'u1')).length).toBe(1);
  });
});
