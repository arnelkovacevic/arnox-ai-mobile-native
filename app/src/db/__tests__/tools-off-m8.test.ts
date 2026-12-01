/** @jest-environment node */
import { createConversation, getConversation, parseToolsOff, setToolsOff } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('isključeni alati po razgovoru (migracija v8)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('podrazumijevano su svi alati uključeni (prazna lista isključenih)', async () => {
    const id = await createConversation(db, 'A', 'm', null, 'u1');
    expect((await getConversation(db, id))?.toolsOff).toEqual([]);
  });

  it('čuva isključene alate po razgovoru i čisti duplikate i nevažeća imena', async () => {
    const a = await createConversation(db, 'A', 'm', null, 'u1');
    const b = await createConversation(db, 'B', 'm', null, 'u1');
    await setToolsOff(db, a, ['calc', 'calc', 'Bad Name!', 'now']);
    expect((await getConversation(db, a))?.toolsOff).toEqual(['calc', 'now']);
    expect((await getConversation(db, b))?.toolsOff).toEqual([]);
  });

  it('neispravan JSON u koloni se tretira kao prazan', () => {
    expect(parseToolsOff('nije json')).toEqual([]);
    expect(parseToolsOff(null)).toEqual([]);
    expect(parseToolsOff('{"x":1}')).toEqual([]);
  });

  it('stara baza (verzija 7) ostaje čitljiva i dobija tools_off', async () => {
    const old = await openTestDb();
    await migrateDb(old, 7);
    await old.runAsync("INSERT INTO conversations (title, model) VALUES ('Stari', 'm')");
    await migrateDb(old);
    expect((await getConversation(old, 1))?.title).toBe('Stari');
    expect((await getConversation(old, 1))?.toolsOff).toEqual([]);
  });
});
