/** @jest-environment node */
// Projekti: CRUD, veza razgovora, brisanje projekta bez gubitka razgovora, odvojeni vlasnici.
import { createConversation, getConversation, setPinned } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import {
  searchProjectConversations,
  cleanProjectName,
  createProject,
  deleteProject,
  getConversationProjectId,
  getProject,
  listProjectConversations,
  listProjects,
  MAX_PROJECT_NAME,
  setConversationProject,
  updateProject,
} from '@/db/projects';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('projekti', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('naziv se čisti i skraćuje, a upute se trimuju', async () => {
    expect(cleanProjectName('  Moj   projekat  ')).toBe('Moj projekat');
    expect(cleanProjectName('x'.repeat(200))).toHaveLength(MAX_PROJECT_NAME);
    const id = await createProject(db, 'u1', '  Proba  ', '  pisi kratko  ');
    const p = await getProject(db, id);
    expect(p).toMatchObject({ id, name: 'Proba', instructions: 'pisi kratko' });
  });

  it('lista i izmjena: izmjena mijenja naziv i upute', async () => {
    const a = await createProject(db, 'u1', 'A', '');
    const b = await createProject(db, 'u1', 'B', '');
    await updateProject(db, a, 'A2', 'nove upute');
    const list = await listProjects(db, 'u1');
    expect(list.map((p) => p.id).sort()).toEqual([a, b].sort());
    expect(list.find((p) => p.id === a)).toMatchObject({ name: 'A2', instructions: 'nove upute' });
  });

  it('projekti jednog korisnika ne vide se drugom', async () => {
    await createProject(db, 'u1', 'Tajni', '');
    expect(await listProjects(db, 'u2')).toEqual([]);
  });

  it('razgovor se veže za projekat i vidi se u listi projekta', async () => {
    const p = await createProject(db, 'u1', 'P', '');
    const c1 = await createConversation(db, 'prvi', 'm', null, 'u1');
    const c2 = await createConversation(db, 'drugi', 'm', null, 'u1');
    await setConversationProject(db, c1, p);
    expect(await getConversationProjectId(db, c1)).toBe(p);
    expect(await getConversationProjectId(db, c2)).toBeNull();
    const inProject = await listProjectConversations(db, 'u1', p);
    expect(inProject.map((c) => c.id)).toEqual([c1]);
  });

  it('prikvačeni razgovor u projektu ide prvi', async () => {
    const p = await createProject(db, 'u1', 'P', '');
    const older = await createConversation(db, 'stari', 'm', null, 'u1');
    const newer = await createConversation(db, 'novi', 'm', null, 'u1');
    await setConversationProject(db, older, p);
    await setConversationProject(db, newer, p);
    await setPinned(db, older, true);
    const list = await listProjectConversations(db, 'u1', p);
    expect(list[0].id).toBe(older);
  });

  it('brisanje projekta: razgovori ostaju bez projekta, poruke se ne brišu', async () => {
    const p = await createProject(db, 'u1', 'P', '');
    const c = await createConversation(db, 'razgovor', 'm', null, 'u1');
    await setConversationProject(db, c, p);
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', 'pozdrav', 1)", c);
    await deleteProject(db, p);
    expect(await getProject(db, p)).toBeNull();
    expect(await getConversationProjectId(db, c)).toBeNull();
    expect(await getConversation(db, c)).not.toBeNull();
    const msgs = await db.getAllAsync<{ n: number }>('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?', c);
    expect(msgs[0].n).toBe(1);
  });
});

describe('pretraga razgovora u projektu', () => {
  it('traži po naslovu i sadržaju poruka samo unutar projekta', async () => {
    const db = await openTestDb();
    await migrateDb(db);
    const p = await createProject(db, 'u1', 'P', '');
    const a = await createConversation(db, 'Plan putovanja', 'm', null, 'u1');
    const b = await createConversation(db, 'Ručak', 'm', null, 'u1');
    const c = await createConversation(db, 'Plan izvan projekta', 'm', null, 'u1');
    await setConversationProject(db, a, p);
    await setConversationProject(db, b, p);
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', 'kupiti jabuke', 1)", b);
    expect((await searchProjectConversations(db, 'u1', p, 'plan')).map((x) => x.id)).toEqual([a]);
    expect((await searchProjectConversations(db, 'u1', p, 'jabuke')).map((x) => x.id)).toEqual([b]);
    expect((await searchProjectConversations(db, 'u1', p, 'plan')).map((x) => x.id)).not.toContain(c);
  });
});

describe('migracija 17: projekti', () => {
  it('postojeći razgovori ostaju i nemaju projekat', async () => {
    const db = await openTestDb();
    await migrateDb(db, 16);
    const c = await createConversation(db, 'stari', 'm', null, 'u1');
    await migrateDb(db);
    expect(await getConversationProjectId(db, c)).toBeNull();
    expect(await getConversation(db, c)).not.toBeNull();
  });
});
