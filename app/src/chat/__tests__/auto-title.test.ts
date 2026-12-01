/** @jest-environment node */
import { autoTitleFrom } from '@/chat/auto-title';
import { createConversation, renameConversation, setAutoTitle, listConversations } from '@/db/conversations';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import { enqueueSync, listPending } from '@/db/sync-pending';

describe('pravilo za automatski naslov', () => {
  it('prve četiri riječi i "…" kad ima više, najviše 40 znakova', () => {
    expect(autoTitleFrom('Kako da napravim zadatak za Node.js?')).toBe('Kako da napravim zadatak…');
  });

  it('kratak tekst se uzima cijeli, bez "…"', () => {
    expect(autoTitleFrom('Zdravo svima')).toBe('Zdravo svima');
  });

  it('višak razmaka, novi redovi i markdown znakovi se uklanjaju', () => {
    expect(autoTitleFrom('  ## **Plan**   za\n\n   Rim  koji   traje  ')).toBe('Plan za Rim koji…');
    expect(autoTitleFrom('- "Napiši pjesmu"')).toBe('Napiši pjesmu');
  });

  it('ne prelazi 40 znakova, skraćuje na zadnjoj cijeloj riječi', () => {
    const t = autoTitleFrom('Objasni detaljno kvantnu fiziku i relativnost za početnike bez matematike');
    expect(t!.length).toBeLessThanOrEqual(40);
    expect(t!.endsWith('…')).toBe(true);
    expect(t!.startsWith('Objasni detaljno')).toBe(true);
  });

  it('poruka koja počinje kodom ili URL-om preskače te riječi', () => {
    expect(autoTitleFrom('`npm install` napravi projekat za React')).toBe('napravi projekat za React');
    expect(autoTitleFrom('https://primjer.ba/clanak pročitaj sažetak')).toBe('pročitaj sažetak');
  });

  it('prazna ili samo kodna poruka daje null (ostaje privremeni naslov)', () => {
    expect(autoTitleFrom('   ')).toBeNull();
    expect(autoTitleFrom('https://a.ba')).toBeNull();
  });
});

describe('upis naslova u bazu i red čekanja', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
  });

  it('automatski naslov se upisuje dok korisnik nije ručno preimenovao', async () => {
    const id = await createConversation(db, 'privremeni', 'm', null, 'u1');
    await setAutoTitle(db, id, 'Plan za Milano');
    expect((await listConversations(db, 'u1'))[0].title).toBe('Plan za Milano');
  });

  it('ručno preimenovan razgovor se NE mijenja automatski', async () => {
    const id = await createConversation(db, 'privremeni', 'm', null, 'u1');
    await renameConversation(db, id, 'Moj naslov');
    await setAutoTitle(db, id, 'Plan za Milano');
    expect((await listConversations(db, 'u1'))[0].title).toBe('Moj naslov');
  });

  it('red čekanja prima put_conversation sa naslovom kad slanje ne uspije', async () => {
    await enqueueSync(db, '3f2504e0-4f89-41d3-9a0c-0305e82c3301', 'put_conversation', { title: 'Plan za Milano' });
    const rows = await listPending(db);
    expect(rows[0].op).toBe('put_conversation');
    expect(JSON.parse(rows[0].payload_json)).toEqual({ title: 'Plan za Milano' });
  });
});
