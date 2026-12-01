// Migracija 13: tabela attachments prima vrstu 'xlsx', a postojeći PDF/CSV prilozi ostaju.
import { addAttachment, listAttachments } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('prilozi: XLSX (migracija 13)', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db, 12);
  });

  it('postojeći CSV ostaje nakon migracije, a XLSX se može upisati', async () => {
    await db.runAsync("INSERT INTO conversations (title, model, created_at, updated_at) VALUES ('t', 'm', 1, 1)");
    const conv = (await db.getAllAsync<{ id: number }>('SELECT id FROM conversations'))[0].id;
    await addAttachment(db, conv, { serverId: 5, kind: 'csv', name: 'stari.csv', size: 10, units: 3, chunks: 1 });
    await migrateDb(db);
    const rows = await listAttachments(db, conv);
    expect(rows.map((r) => [r.kind, r.name])).toEqual([['csv', 'stari.csv']]);
    await addAttachment(db, conv, { serverId: 6, kind: 'xlsx', name: 'plan.xlsx', size: 20, units: 120, chunks: 4 });
    const after = await listAttachments(db, conv);
    expect(after.map((r) => r.kind)).toEqual(['csv', 'xlsx']);
  });
});
