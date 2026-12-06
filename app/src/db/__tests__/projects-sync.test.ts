/** @jest-environment node */
// Sinhronizacija projekata: lokalne izmjene se šalju, brisanje ostaje označeno do slanja, povučeni projekti i veza razgovora.
import { createConversation } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import {
  applyRemoteProject,
  conversationProjectsToPush,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  markProjectSynced,
  projectsToPush,
  removeMissingRemoteProjects,
  setConversationProject,
  setConversationProjectFromRemote,
} from '@/db/projects';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('sinhronizacija projekata', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('nov projekat čeka slanje, a poslani dobija UUID i više nije označen', async () => {
    const id = await createProject(db, 'u1', 'Plan', 'upute');
    expect((await projectsToPush(db)).map((p) => p.id)).toEqual([id]);
    await markProjectSynced(db, id, 'a1b2c3d4-0000-4000-8000-000000000001');
    expect(await projectsToPush(db)).toEqual([]);
  });

  it('brisanje ostaje označeno dok se ne pošalje, a lokalno nestaje iz liste', async () => {
    const id = await createProject(db, 'u1', 'Za brisanje', '');
    await markProjectSynced(db, id, 'a1b2c3d4-0000-4000-8000-000000000002');
    await deleteProject(db, id);
    expect(await getProject(db, id)).toBeNull();
    expect(await listProjects(db, 'u1')).toEqual([]);
    const pending = await projectsToPush(db);
    expect(pending).toEqual([expect.objectContaining({ id, deleted: true })]);
  });

  it('povučen projekat se dodaje, a ako je obrisan na drugom uređaju lokalno nestaje', async () => {
    await applyRemoteProject(db, 'u1', 'r-1', 'Sa servera', 'x');
    expect((await listProjects(db, 'u1')).map((p) => p.name)).toEqual(['Sa servera']);
    await removeMissingRemoteProjects(db, 'u1', []);
    expect(await listProjects(db, 'u1')).toEqual([]);
  });

  it('lokalna izmjena koja čeka slanje pobjeđuje nad povučenom', async () => {
    const id = await createProject(db, 'u1', 'Lokalno', '');
    await markProjectSynced(db, id, 'r-2');
    await db.runAsync("UPDATE projects SET dirty = 1, name = 'Lokalna izmjena' WHERE id = ?", id);
    await applyRemoteProject(db, 'u1', 'r-2', 'Sa servera', '');
    expect((await getProject(db, id))?.name).toBe('Lokalna izmjena');
  });

  it('veza razgovora sa projektom: lokalna promjena se šalje, a povučena se primjenjuje samo ako nema lokalne izmjene', async () => {
    const proj = await createProject(db, 'u1', 'P', '');
    await markProjectSynced(db, proj, 'r-3');
    const conv = await createConversation(db, 'R', 'm', 'conv-1', 'u1');
    await setConversationProject(db, conv, proj);
    expect(await conversationProjectsToPush(db)).toEqual([expect.objectContaining({ conversationId: conv, projectRemoteId: 'r-3' })]);
    await setConversationProjectFromRemote(db, 'conv-1', 'r-3');
    const row = await db.getAllAsync<{ project_id: number | null }>('SELECT project_id FROM conversations WHERE id = ?', conv);
    expect(row[0].project_id).toBe(proj);
  });
});
