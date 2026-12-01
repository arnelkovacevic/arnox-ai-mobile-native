/** @jest-environment node */
import {
  addMessage,
  createConversation,
  deleteMessagesAfter,
  getConversation,
  getMessages,
  setConversationModel,
  setConversationThinking,
  setSystemPrompt,
  updateMessageContent,
} from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

describe('M5 repo', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('model i sistemski prompt se čuvaju po razgovoru', async () => {
    const a = await createConversation(db, 'A', 'qwen3.5:4b', null, 'u1');
    const b = await createConversation(db, 'B', 'qwen3.5:4b', null, 'u1');
    await setConversationModel(db, a, 'qwen2.5-coder:3b');
    await setSystemPrompt(db, a, '  Odgovaraj kratko.  ');
    const ca = await getConversation(db, a);
    const cb = await getConversation(db, b);
    expect(ca?.model).toBe('qwen2.5-coder:3b');
    expect(ca?.systemPrompt).toBe('Odgovaraj kratko.');
    expect(cb?.model).toBe('qwen3.5:4b');
    expect(cb?.systemPrompt).toBe('');
  });

  it('prazan model se ignoriše; prompt se ograničava na 2000 znakova', async () => {
    const id = await createConversation(db, 'A', 'm1', null, 'u1');
    await setConversationModel(db, id, '   ');
    await setSystemPrompt(db, id, 'x'.repeat(2500));
    const c = await getConversation(db, id);
    expect(c?.model).toBe('m1');
    expect(c?.systemPrompt).toHaveLength(2000);
  });

  it('uređivanje: izmijenjena poruka i brisanje svega poslije nje', async () => {
    const id = await createConversation(db, 'A', 'm', null, 'u1');
    const u1 = await addMessage(db, id, 'user', 'prvo pitanje');
    await addMessage(db, id, 'bot', 'prvi odgovor');
    const u2 = await addMessage(db, id, 'user', 'drugo pitanje');
    await addMessage(db, id, 'bot', 'drugi odgovor');

    await updateMessageContent(db, u1, 'izmijenjeno pitanje');
    await deleteMessagesAfter(db, id, u1);

    const msgs = await getMessages(db, id);
    expect(msgs.map((m) => m.content)).toEqual(['izmijenjeno pitanje']);
    expect(msgs.some((m) => m.id === u2)).toBe(false);
  });

  it('regeneracija: brisanje samo zadnjeg odgovora ostavlja ranije poruke', async () => {
    const id = await createConversation(db, 'A', 'm', null, 'u1');
    const u = await addMessage(db, id, 'user', 'pitanje');
    const b = await addMessage(db, id, 'bot', 'odgovor');
    await deleteMessagesAfter(db, id, u);
    const msgs = await getMessages(db, id);
    expect(msgs.map((m) => m.id)).toEqual([u]);
    expect(msgs.some((m) => m.id === b)).toBe(false);
  });

  it('razmišljanje se pamti po razgovoru (podrazumijevano isključeno)', async () => {
    const a = await createConversation(db, 'A', 'qwen3.5:4b', null, 'u1');
    const b = await createConversation(db, 'B', 'qwen3.5:4b', null, 'u1');
    await setConversationThinking(db, a, true);
    expect((await getConversation(db, a))?.thinking).toBe(true);
    expect((await getConversation(db, b))?.thinking).toBe(false);
  });
});
