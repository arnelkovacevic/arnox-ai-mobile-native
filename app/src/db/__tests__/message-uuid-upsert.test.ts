/** @jest-environment node */
// Poruka sa istim UUID-om (djelimičan odgovor koji je sinhronizacija već dodala) ne pravi duplikat ni grešku.
import { addMessage, createConversation, getMessages } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('addMessage sa postojećim UUID-om', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('drugi upis istog UUID-a osvježava sadržaj i vraća isti id', async () => {
    const conv = await createConversation(db, 'A', 'm1', null, 'u1');
    const first = await addMessage(db, conv, 'bot', 'Zdra', null, 'uuid-1');
    const second = await addMessage(db, conv, 'bot', 'Zdravo, kako si?', null, 'uuid-1');
    expect(second).toBe(first);
    const msgs = await getMessages(db, conv);
    expect(msgs.length).toBe(1);
    expect(msgs[0].content).toBe('Zdravo, kako si?');
  });
});
