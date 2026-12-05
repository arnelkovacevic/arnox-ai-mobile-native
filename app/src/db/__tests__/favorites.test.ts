/** @jest-environment node */
// Omiljeni prilozi: migracija 18 i označavanje po serverskom ID-u.
import { isAttachmentFavorite, setAttachmentFavorite } from '@/db/favorites';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('omiljeni prilozi', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db, 17);
    await db.runAsync("INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at) VALUES (1, 'R', 'm', 0, 0, 1, 1)");
    await db.runAsync("INSERT INTO attachments (id, server_id, conversation_id, kind, name, size, units, chunks, created_at) VALUES (1, 99, 1, 'image', 'slika.jpg', 5, 0, 0, 1)");
    await migrateDb(db);
  });

  it('prilog nije omiljen dok se ne označi, pa se označava i vraća', async () => {
    expect(await isAttachmentFavorite(db, 99)).toBe(false);
    await setAttachmentFavorite(db, 99, true);
    expect(await isAttachmentFavorite(db, 99)).toBe(true);
    await setAttachmentFavorite(db, 99, false);
    expect(await isAttachmentFavorite(db, 99)).toBe(false);
  });

  it('nepostojeći prilog je nije omiljen i ne mijenja druge', async () => {
    await setAttachmentFavorite(db, 12345, true);
    expect(await isAttachmentFavorite(db, 12345)).toBe(false);
    expect(await isAttachmentFavorite(db, 99)).toBe(false);
  });
});
