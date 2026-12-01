/** @jest-environment node */
import { addAttachment, createConversation, deleteAttachmentRow, listAttachments } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('prilozi razgovora (migracija v10)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('prilog se vezuje za razgovor i može se izlistati i obrisati', async () => {
    const a = await createConversation(db, 'A', 'm', null, 'u1');
    const b = await createConversation(db, 'B', 'm', null, 'u1');
    const id = await addAttachment(db, a, { serverId: 7, kind: 'pdf', name: 'doc.pdf', size: 100, units: 10, chunks: 12 });
    expect((await listAttachments(db, a)).map((r) => r.name)).toEqual(['doc.pdf']);
    expect(await listAttachments(db, b)).toEqual([]);
    expect((await listAttachments(db, a))[0].serverId).toBe(7);
    await deleteAttachmentRow(db, id);
    expect(await listAttachments(db, a)).toEqual([]);
  });

  it('brisanje razgovora briše i njegove priloge lokalno', async () => {
    const a = await createConversation(db, 'A', 'm', null, 'u1');
    await addAttachment(db, a, { serverId: 1, kind: 'csv', name: 'data.csv', size: 1, units: 5, chunks: 1 });
    await db.runAsync('DELETE FROM conversations WHERE id = ?', a);
    const left = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM attachments');
    expect(left[0].c).toBe(0);
  });
});
