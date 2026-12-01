/** @jest-environment node */
import {
  addSources,
  createConversation,
  addMessage,
  getConversation,
  listSourcesByConversation,
  parseWebMode,
  setConversationWebMode,
} from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('pretraga na webu (migracija v9)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('podrazumijevani način je isključeno', async () => {
    const id = await createConversation(db, 'A', 'm', null, 'u1');
    expect((await getConversation(db, id))?.webMode).toBe('off');
  });

  it('čuva način po razgovoru i odbija nepoznate vrijednosti', async () => {
    const a = await createConversation(db, 'A', 'm', null, 'u1');
    const b = await createConversation(db, 'B', 'm', null, 'u1');
    await setConversationWebMode(db, a, 'always');
    expect((await getConversation(db, a))?.webMode).toBe('always');
    expect((await getConversation(db, b))?.webMode).toBe('off');
    expect(parseWebMode('nepoznato')).toBe('off');
    expect(parseWebMode('auto')).toBe('auto');
  });

  it('izvori se čuvaju po poruci, numerisani i grupisani', async () => {
    const conv = await createConversation(db, 'A', 'm', null, 'u1');
    const botId = await addMessage(db, conv, 'bot', 'odgovor', null);
    await addSources(db, botId, [
      { n: 1, title: 'Prvi', url: 'https://one.example/a', domain: 'one.example' },
      { n: 2, title: 'Drugi', url: 'https://two.example/b', domain: 'two.example' },
    ]);
    const map = await listSourcesByConversation(db, conv);
    expect(map.get(botId)?.map((s) => s.n)).toEqual([1, 2]);
    expect(map.get(botId)?.[1].domain).toBe('two.example');
  });

  it('izvori nestaju sa porukom (kaskadno brisanje)', async () => {
    const conv = await createConversation(db, 'A', 'm', null, 'u1');
    const botId = await addMessage(db, conv, 'bot', 'odgovor', null);
    await addSources(db, botId, [{ n: 1, title: 'X', url: 'https://x.example/', domain: 'x.example' }]);
    await db.runAsync('DELETE FROM messages WHERE id = ?', botId);
    expect((await listSourcesByConversation(db, conv)).size).toBe(0);
  });
});
