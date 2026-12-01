/** @jest-environment node */
import {
  addMessage,
  addToolEvents,
  createConversation,
  deleteConversation,
  getConversation,
  listToolEventsByConversation,
  setToolsEnabled,
} from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('M7 repo i migracija', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('alati su podrazumijevano isključeni, pa se uključuju po razgovoru', async () => {
    const a = await createConversation(db, 'A', 'qwen3.5:4b', null, 'u1');
    const b = await createConversation(db, 'B', 'qwen3.5:4b', null, 'u1');
    await setToolsEnabled(db, a, true);
    expect((await getConversation(db, a))?.toolsEnabled).toBe(true);
    expect((await getConversation(db, b))?.toolsEnabled).toBe(false);
  });

  it('pozivi alata se vežu za poruku i vraćaju po razgovoru', async () => {
    const conv = await createConversation(db, 'A', 'qwen3.5:4b', null, 'u1');
    await addMessage(db, conv, 'user', 'Koliko je 17 * 23?');
    const bot = await addMessage(db, conv, 'bot', 'Rezultat je 391.');
    await addToolEvents(db, bot, [
      { callId: 'c1', name: 'calc', args: '{"expression":"17 * 23"}', resultSummary: '{"value":391}', error: null, durationMs: 3, status: 'ok' },
      { callId: 'c2', name: 'nope', args: '{}', resultSummary: null, error: 'unknown_tool', durationMs: 0, status: 'error' },
    ]);
    const map = await listToolEventsByConversation(db, conv);
    const list = map.get(bot)!;
    expect(list.map((e) => e.name)).toEqual(['calc', 'nope']);
    expect(list[1].status).toBe('error');
    expect(list[1].error).toBe('unknown_tool');
  });

  it('brisanje razgovora briše i pozive alata (kaskada)', async () => {
    const conv = await createConversation(db, 'A', 'm', null, 'u1');
    const bot = await addMessage(db, conv, 'bot', 'x');
    await addToolEvents(db, bot, [{ callId: 'c', name: 'now', args: '{}', resultSummary: null, error: null, durationMs: 1, status: 'ok' }]);
    await deleteConversation(db, conv);
    const left = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM tool_events');
    expect(left[0].c).toBe(0);
  });

  it('stara baza (verzija 6, s porukama) ostaje čitljiva i dobija tool_events i tools_enabled', async () => {
    const old = await openTestDb();
    await migrateDb(old, 6);
    await old.runAsync("INSERT INTO conversations (title, model) VALUES ('Stari', 'qwen3.5:4b')");
    await old.runAsync("INSERT INTO messages (conversation_id, role, content) VALUES (1, 'bot', 'odgovor')");
    await migrateDb(old);
    const msgs = await old.getAllAsync<{ content: string }>('SELECT content FROM messages');
    expect(msgs.map((m) => m.content)).toEqual(['odgovor']);
    expect((await getConversation(old, 1))?.toolsEnabled).toBe(false);
    const tables = await old.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE name = 'tool_events'");
    expect(tables).toHaveLength(1);
  });
});
