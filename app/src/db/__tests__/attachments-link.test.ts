// Veza prilog-poruka lokalno: prilozi čekanja, veza uz poruku, odvojen server id, dolazak sa servera i migracija 15.
import { addAttachment, applyRemoteAttachments, createConversation, linkPendingAttachments, listAttachments, listAttachmentsByConversation, listMessageServerAttachmentIds } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import { displayNameFor } from '@/attachments/pickAttachment';

describe('veza prilog-poruka (lokalno)', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('prilog čeka dok nije vezan za poruku, pa dobija server id poruke redom', async () => {
    const conv = await createConversation(db, 'razgovor', 'm', null, 'u1');
    const a = await addAttachment(db, conv, { serverId: 11, kind: 'xlsx', name: 'plan.xlsx', size: 1, units: 3, chunks: 1 });
    const b = await addAttachment(db, conv, { serverId: 12, kind: 'csv', name: 'podaci.csv', size: 1, units: 2, chunks: 1 });
    expect((await listAttachments(db, conv)).map((r) => r.id)).toEqual([a, b]);
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', 'pitanje', 1)", conv);
    const msg = Number((await db.getAllAsync<{ id: number }>('SELECT id FROM messages'))[0].id);
    await linkPendingAttachments(db, conv, msg);
    expect(await listAttachments(db, conv)).toEqual([]);
    expect(await listMessageServerAttachmentIds(db, msg)).toEqual([11, 12]);
    const all = await listAttachmentsByConversation(db, conv);
    expect(all.map((r) => r.messageId)).toEqual([msg, msg]);
  });

  it('brisanje poruke briše i vezu, a prilog ostaje u bazi', async () => {
    const conv = await createConversation(db, 'razgovor', 'm', null, 'u1');
    const a = await addAttachment(db, conv, { serverId: 21, kind: 'pdf', name: 'doc.pdf', size: 1, units: 2, chunks: 1 });
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', 'pitanje', 1)", conv);
    const msg = Number((await db.getAllAsync<{ id: number }>('SELECT id FROM messages'))[0].id);
    await linkPendingAttachments(db, conv, msg);
    await db.runAsync('DELETE FROM messages WHERE id = ?', msg);
    expect(await listMessageServerAttachmentIds(db, msg)).toEqual([]);
    const left = await db.getAllAsync<{ id: number }>('SELECT id FROM attachments WHERE id = ?', a);
    expect(left).toHaveLength(1);
  });

  it('prilog sa servera uz poruku: dopunjuje vezu, bez praznog prepisivanja postojećeg zapisa', async () => {
    const conv = await createConversation(db, 'razgovor', 'm', null, 'u1');
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at, uuid) VALUES (?, 'user', 'pitanje', 1, 'u-1')", conv);
    const msg = Number((await db.getAllAsync<{ id: number }>('SELECT id FROM messages'))[0].id);
    await applyRemoteAttachments(db, conv, msg, [{ id: 31, name: 'daljinski.xlsx', kind: 'xlsx', size: 9 }]);
    await applyRemoteAttachments(db, conv, msg, [{ id: 31, name: 'daljinski.xlsx', kind: 'xlsx', size: 9 }]);
    const rows = await listAttachmentsByConversation(db, conv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'daljinski.xlsx', serverId: 31, units: 0, messageId: msg });
    expect(await listMessageServerAttachmentIds(db, msg)).toEqual([31]);
  });
});

describe('migracija 15', () => {
  it('veza iz migracije 14 (message_id na prilogu) prelazi u tabelu veza', async () => {
    const db = await openTestDb();
    await migrateDb(db, 14);
    const conv = await createConversation(db, 'razgovor', 'm', null, 'u1');
    await db.runAsync("INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, 'user', 'pitanje', 1)", conv);
    const msg = Number((await db.getAllAsync<{ id: number }>('SELECT id FROM messages'))[0].id);
    await addAttachment(db, conv, { serverId: 41, kind: 'csv', name: 'stari.csv', size: 1, units: 1, chunks: 1 });
    await db.runAsync('UPDATE attachments SET message_id = ?', msg);
    await migrateDb(db);
    expect(await listMessageServerAttachmentIds(db, msg)).toEqual([41]);
    expect(await listAttachments(db, conv)).toEqual([]);
  });
});

describe('prikazno ime priloga', () => {
  it('koristi ime iz picker-a, a ako nedostaje pravi Prilog-<datum>.<ekstenzija>', () => {
    expect(displayNameFor('Igraonice Zenica.xlsx', 'application/x', new Date('2026-12-01T10:00:00Z'))).toBe('Igraonice Zenica.xlsx');
    expect(displayNameFor(undefined, 'application/pdf', new Date('2026-12-01T10:00:00Z'))).toBe('Prilog-2026-12-01.pdf');
    expect(displayNameFor('   ', 'text/csv', new Date('2026-12-01T10:00:00Z'))).toBe('Prilog-2026-12-01.csv');
    expect(displayNameFor(undefined, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', new Date('2026-12-01T10:00:00Z'))).toBe('Prilog-2026-12-01.xlsx');
  });
});
