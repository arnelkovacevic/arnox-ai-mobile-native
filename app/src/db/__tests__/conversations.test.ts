/** @jest-environment node */
import {
  addMessage,
  createConversation,
  deleteConversation,
  getConversation,
  getMessages,
  listConversations,
  likePattern,
  makeTitle,
  renameConversation,
  setPinned,
} from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('razgovori', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('auto naslov iz prve poruke, skraćen na 80 znakova', async () => {
    const id = await createConversation(db, '  Kako   da  ' + 'x'.repeat(100), 'qwen3.5:4b');
    const conv = await getConversation(db, id);
    expect(conv?.title.length).toBe(80);
    expect(conv?.titleCustom).toBe(false);
    expect(makeTitle('')).toBe('Novi chat');
  });

  it('razgovor pamti model i stanje prikvačivanja', async () => {
    const id = await createConversation(db, 'x', 'qwen2.5-coder:3b');
    await setPinned(db, id, true);
    const conv = await getConversation(db, id);
    expect(conv?.model).toBe('qwen2.5-coder:3b');
    expect(conv?.pinned).toBe(true);
  });

  it('ručno preimenovanje označava naslov kao vlastiti', async () => {
    const id = await createConversation(db, 'auto', 'm');
    await renameConversation(db, id, '  Moj naslov  ');
    await renameConversation(db, id, '   ');
    const conv = await getConversation(db, id);
    expect(conv?.title).toBe('Moj naslov');
    expect(conv?.titleCustom).toBe(true);
  });

  it('prikvačeni su prvi, zatim po zadnjoj aktivnosti', async () => {
    const a = await createConversation(db, 'A', 'm');
    const b = await createConversation(db, 'B', 'm');
    const c = await createConversation(db, 'C', 'm');
    await db.runAsync('UPDATE conversations SET updated_at = 100 WHERE id = ?', a);
    await db.runAsync('UPDATE conversations SET updated_at = 200 WHERE id = ?', b);
    await db.runAsync('UPDATE conversations SET updated_at = 300 WHERE id = ?', c);
    await setPinned(db, a, true);
    const list = await listConversations(db);
    expect(list.map((x) => x.id)).toEqual([a, c, b]);
  });

  it('pretraga po naslovu i po sadržaju poruka', async () => {
    const r = await createConversation(db, 'React Native pitanja', 'm');
    const t = await createConversation(db, 'Recept za pitu', 'm');
    await addMessage(db, t, 'user', 'treba mi brašno i jaja');
    expect((await listConversations(db, 'react')).map((x) => x.id)).toEqual([r]);
    expect((await listConversations(db, 'brašno')).map((x) => x.id)).toEqual([t]);
    expect(await listConversations(db, 'nema-ovoga')).toEqual([]);
  });

  it('pretraga tretira % i _ kao običan tekst', async () => {
    await createConversation(db, '100% jasno', 'm');
    await createConversation(db, 'bez toga', 'm');
    const found = await listConversations(db, '%');
    expect(found.map((x) => x.title)).toEqual(['100% jasno']);
    expect(likePattern('a_b%c')).toBe('%a\\_b\\%c%');
  });

  it('poruka osvježava aktivnost razgovora', async () => {
    const a = await createConversation(db, 'A', 'm');
    const b = await createConversation(db, 'B', 'm');
    await db.runAsync('UPDATE conversations SET updated_at = 1 WHERE id = ?', a);
    await db.runAsync('UPDATE conversations SET updated_at = 2 WHERE id = ?', b);
    await addMessage(db, a, 'user', 'novo');
    expect((await listConversations(db))[0].id).toBe(a);
  });

  it('brisanje razgovora briše i njegove poruke (kaskada), a drugi ostaju', async () => {
    const a = await createConversation(db, 'A', 'm');
    const b = await createConversation(db, 'B', 'm');
    await addMessage(db, a, 'user', 'a1');
    await addMessage(db, a, 'bot', 'a2');
    await addMessage(db, b, 'user', 'b1');
    await deleteConversation(db, a);
    const left = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM messages');
    expect(left[0].c).toBe(1);
    expect(await getMessages(db, a)).toEqual([]);
    expect((await listConversations(db)).map((x) => x.id)).toEqual([b]);
  });

  it('poruke se vraćaju redom', async () => {
    const id = await createConversation(db, 'x', 'm');
    await addMessage(db, id, 'user', 'prvo');
    await addMessage(db, id, 'bot', 'drugo');
    expect((await getMessages(db, id)).map((m) => m.content)).toEqual(['prvo', 'drugo']);
  });
});
