/** @jest-environment node */
// Migracija 16 (slike u prilozima) ne smije obrisati veze poruka i priloga.
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('migracija 16: prilozi sa slikama', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db, 15);
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at) VALUES (1, 'R', 'm', 0, 0, 1, 1)");
    await db.runAsync("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (1, 1, 'user', 'pozdrav', 1)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (1, 99, 1, 'pdf', 'a.pdf', 10, 1, 1, 1)");
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (1, 1, 99, 0)');
  });

  it('veze poruka i priloga ostaju, a vrsta image se prihvata', async () => {
    await migrateDb(db);
    const links = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM message_attachments');
    const atts = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM attachments');
    expect(links?.n).toBe(1);
    expect(atts?.n).toBe(1);
    await db.runAsync("INSERT INTO attachments (server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (100, 1, 'image', 'slika.jpg', 5, 0, 0, 2)");
    const img = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM attachments WHERE kind = 'image'");
    expect(img?.n).toBe(1);
  });

  it('strani ključevi su ponovo uključeni nakon migracije', async () => {
    await migrateDb(db);
    const fk = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(fk?.foreign_keys).toBe(1);
  });
});
