/** @jest-environment node */
import { LATEST_DB_VERSION, migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('migrateDb', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
  });

  it('postavlja user_version na zadnju verziju', async () => {
    await migrateDb(db);
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(LATEST_DB_VERSION);
  });

  it('kreira tabele conversations, messages i settings (bez stare chats)', async () => {
    await migrateDb(db);
    const rows = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    );
    const names = rows.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['conversations', 'messages', 'settings']));
    expect(names).not.toContain('chats');
  });

  it('je idempotentna: drugo pokretanje ne mijenja podatke', async () => {
    await migrateDb(db);
    await db.runAsync("INSERT INTO conversations (title) VALUES ('test')");
    await migrateDb(db);
    const rows = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM conversations');
    expect(rows[0].c).toBe(1);
  });

  it('uključuje foreign_keys na konekciji', async () => {
    await migrateDb(db);
    const row = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(row?.foreign_keys).toBe(1);
  });

  it('odbija nevažeću ulogu poruke (CHECK)', async () => {
    await migrateDb(db);
    await db.runAsync("INSERT INTO conversations (title) VALUES ('x')");
    await expect(
      db.runAsync("INSERT INTO messages (conversation_id, role, content) VALUES (1, 'system', 'x')")
    ).rejects.toThrow();
  });

  it('stara baza (verzija 2 s podacima iz M1) ostaje čitljiva i prelazi u v3 bez gubitka', async () => {
    // Napravi bazu kakva je bila prije M4: verzija 2, razgovori u `chats`.
    await migrateDb(db, 2);
    await db.runAsync("INSERT INTO chats (title) VALUES ('Stari razgovor')");
    await db.runAsync("INSERT INTO chats (title) VALUES ('Drugi')");
    await db.runAsync("INSERT INTO messages (chat_id, role, content) VALUES (1, 'user', 'zdravo')");
    await db.runAsync("INSERT INTO messages (chat_id, role, content) VALUES (1, 'bot', 'bok')");
    await db.runAsync("INSERT INTO settings (key, value) VALUES ('server.url', 'http://x:1')");

    await migrateDb(db);

    const convs = await db.getAllAsync<{ id: number; title: string }>(
      'SELECT id, title FROM conversations ORDER BY id'
    );
    expect(convs.map((c) => c.title)).toEqual(['Stari razgovor', 'Drugi']);
    const msgs = await db.getAllAsync<{ conversation_id: number; role: string; content: string }>(
      'SELECT conversation_id, role, content FROM messages ORDER BY id'
    );
    expect(msgs).toEqual([
      { conversation_id: 1, role: 'user', content: 'zdravo' },
      { conversation_id: 1, role: 'bot', content: 'bok' },
    ]);
    const settings = await db.getAllAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'server.url'");
    expect(settings[0].value).toBe('http://x:1');
  });

  it('podaci ostaju nakon ponovnog otvaranja (restart): migracija se ne ponavlja', async () => {
    await migrateDb(db);
    await db.runAsync("INSERT INTO conversations (title) VALUES ('Trajan')");
    await migrateDb(db); // pokretanje aplikacije drugi put
    const rows = await db.getAllAsync<{ title: string }>('SELECT title FROM conversations');
    expect(rows.map((r) => r.title)).toEqual(['Trajan']);
  });
});

describe('migracija v4 (sistemski prompt)', () => {
  it('baza verzije 3 s razgovorima ostaje čitljiva i dobija system_prompt', async () => {
    const db = await openTestDb();
    await migrateDb(db, 3);
    await db.runAsync("INSERT INTO conversations (title, model) VALUES ('Stari', 'qwen3.5:4b')");
    await db.runAsync("INSERT INTO messages (conversation_id, role, content) VALUES (1, 'user', 'pozdrav')");

    await migrateDb(db);

    const rows = await db.getAllAsync<{ title: string; model: string; system_prompt: string }>(
      'SELECT title, model, system_prompt FROM conversations'
    );
    expect(rows).toEqual([{ title: 'Stari', model: 'qwen3.5:4b', system_prompt: '' }]);
    const msgs = await db.getAllAsync<{ content: string }>('SELECT content FROM messages');
    expect(msgs.map((m) => m.content)).toEqual(['pozdrav']);
  });
});
