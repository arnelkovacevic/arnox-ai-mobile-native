/** @jest-environment node */
// Libreria: prikazuju se samo poslani prilozi korisnika, najnoviji prvi, bez tuđih i neposlanih.
import { listLibrary } from '@/db/library';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('libreria', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at, owner_user_id) VALUES (1, 'Moj chat', 'm', 0, 0, 1, 1, 'u1')");
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at, owner_user_id) VALUES (2, 'Tuđi', 'm', 0, 0, 1, 1, 'u2')");
    await db.runAsync("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (1, 1, 'user', 'x', 1)");
    await db.runAsync("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (2, 2, 'user', 'y', 1)");
    // poslan prilog (slika) u chatu u1, poslan CSV u chatu u1, neposlan prilog u u1, poslan prilog u tuđem chatu
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (1, 11, 1, 'image', 'slika.jpg', 5, 0, 0, 100)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (2, 12, 1, 'csv', 'tabela.csv', 9, 1, 1, 200)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (3, 13, 1, 'pdf', 'neposlan.pdf', 7, 1, 1, 300)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (4, 14, 2, 'pdf', 'tudji.pdf', 7, 1, 1, 400)");
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (1, 1, 11, 0)');
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (1, 2, 12, 1)');
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (2, 4, 14, 0)');
  });

  it('vraća poslane priloge korisnika, najnoviji prvi, sa nazivom chata', async () => {
    const items = await listLibrary(db, 'u1');
    expect(items.map((i) => i.serverId)).toEqual([12, 11]);
    expect(items[0]).toMatchObject({ kind: 'csv', name: 'tabela.csv', conversationId: 1, conversationTitle: 'Moj chat', favorite: false });
  });

  it('nema priloga za drugog korisnika bez svojih poruka', async () => {
    expect((await listLibrary(db, 'u3')).length).toBe(0);
  });
});
