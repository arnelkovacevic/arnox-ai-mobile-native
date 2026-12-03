/** @jest-environment node */
// Pravila brisanja slika: koje slike pripadaju poruci, poslije poruke i razgovoru (nad test bazom).
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import { imagesAfterMessage, imagesOfConversation, imagesOfMessages } from '../image-cleanup';

jest.mock('@/storage/settings', () => ({ getServerUrl: () => null }));
jest.mock('@/storage/token', () => ({ loadToken: async () => null }));

describe('slike po poruci i razgovoru', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at) VALUES (1, 'R', 'm', 0, 0, 1, 1)");
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at) VALUES (2, 'S', 'm', 0, 0, 1, 1)");
    for (const [id, conv] of [[1, 1], [2, 1], [3, 1], [4, 2]] as const) {
      await db.runAsync(`INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (${id}, ${conv}, 'user', 'x', ${id})`);
    }
    // Prilog 10: slika uz poruku 1. Prilog 11: slika uz poruku 3. Prilog 12: PDF uz poruku 2. Prilog 13: slika u razgovoru 2.
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (10, 110, 1, 'image', 's1', 1, 0, 0, 1)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (11, 111, 1, 'image', 's2', 1, 0, 0, 1)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (12, 112, 1, 'pdf', 'd.pdf', 1, 1, 1, 1)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (13, 113, 2, 'image', 's3', 1, 0, 0, 1)");
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (1, 10, 110, 0)');
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (3, 11, 111, 0)');
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (2, 12, 112, 0)');
    await db.runAsync('INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (4, 13, 113, 0)');
  });

  it('poruka vraća samo svoje slike (PDF se ne briše kao slika)', async () => {
    expect(await imagesOfMessages(db, [1])).toEqual([{ id: 10, serverId: 110 }]);
    expect(await imagesOfMessages(db, [2])).toEqual([]);
  });

  it('poslije poruke: samo slike čiji je id veći (ili jednak, ako je uključena)', async () => {
    expect((await imagesAfterMessage(db, 1, 1, false)).map((r) => r.id)).toEqual([11]);
    expect((await imagesAfterMessage(db, 1, 1, true)).map((r) => r.id)).toEqual([10, 11]);
  });

  it('razgovor vraća sve svoje slike, bez tuđih', async () => {
    expect((await imagesOfConversation(db, 1)).map((r) => r.id).sort()).toEqual([10, 11]);
    expect((await imagesOfConversation(db, 2)).map((r) => r.id)).toEqual([13]);
  });
});
