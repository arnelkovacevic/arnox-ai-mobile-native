/** @jest-environment node */
import { addMessage, createConversation, getMessages } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import { buildRequestInfo } from '@/chat/plan';

describe('skraćivanje konteksta ne briše istoriju u bazi', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('dug razgovor ostaje potpun u bazi nakon slanja zahtjeva', async () => {
    const id = await createConversation(db, 'Dug', 'm', null, 'u1');
    for (let i = 0; i < 60; i++) {
      await addMessage(db, id, i % 2 ? 'bot' : 'user', `poruka ${i} ` + 'x'.repeat(300), null);
    }
    const stored = await getMessages(db, id);
    const req = buildRequestInfo('', stored.map((m) => ({ id: m.id, role: m.role, content: m.content })));
    expect(req.dropped).toBeGreaterThan(0);
    expect((await getMessages(db, id)).length).toBe(60);
  });
});
