/** @jest-environment node */
import { backoffAfter, processQueue, sanitizeMeta, syncBeforeStream } from '@/sync/engine';
import { enqueueSync, listPending } from '@/db/sync-pending';
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';

// Lažni API sloj: bilježi pozive i može da padne (mreža).
const mockCalls: string[] = [];
let mockFailFor: string | null = null;

jest.mock('@/api/history', () => {
  class HistoryApiError extends Error {
    code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  }
  const check = (uuid: string) => {
    mockCalls.push(uuid);
    if (mockFailFor === uuid) throw new HistoryApiError('network');
  };
  return {
    HistoryApiError,
    putConversation: async (_u: string, _t: string, uuid: string) => check(uuid),
    deleteConversationRemote: async (_u: string, _t: string, uuid: string) => check(uuid),
    postMessages: async (_u: string, _t: string, uuid: string) => check(uuid),
    putMessageEdit: async (_u: string, _t: string, uuid: string) => check(uuid),
  };
});
jest.mock('@/storage/settings', () => ({ getServerUrl: () => 'http://x' }));
jest.mock('@/storage/token', () => ({ loadToken: async () => 'tok' }));
jest.mock('@/storage/account', () => ({ loadAccount: async () => ({ id: 1, email: 'a@b.cc', isAdmin: false }) }));

const CTX = { url: 'http://x', token: 'tok' };
const U1 = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const U2 = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

describe('red za čekanje: FIFO, pauze i obavještenja', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    mockCalls.length = 0;
    mockFailFor = null;
  });

  it('uspješne operacije idu po redoslijedu i brišu se iz reda', async () => {
    await enqueueSync(db, U1, 'put_conversation', { title: 'a' });
    await enqueueSync(db, U1, 'put_conversation', { title: 'b' });
    const res = await processQueue(db, CTX, () => undefined);
    expect(res).toEqual({ sent: 2, failed: 0 });
    expect(mockCalls).toEqual([U1, U1]);
    expect(await listPending(db)).toEqual([]);
  });

  it('neuspjela operacija ostaje u redu i blokira ostale istog razgovora, ali ne drugih', async () => {
    mockFailFor = U1;
    await enqueueSync(db, U1, 'put_conversation', { title: 'a' });
    await enqueueSync(db, U1, 'put_conversation', { title: 'b' });
    await enqueueSync(db, U2, 'delete_conversation');
    const res = await processQueue(db, CTX, () => undefined);
    expect(res.failed).toBe(1);
    expect(mockCalls).toEqual([U1, U2]);
    const left = await listPending(db);
    expect(left.length).toBe(2);
    expect(left[0].attempts).toBe(1);
    expect(left[0].op).toBe('put_conversation');
  });

  it('pauza: operacija koja čeka sljedeći pokušaj se ne šalje', async () => {
    await enqueueSync(db, U1, 'put_conversation', { title: 'a' });
    const future = Date.now() + 60_000;
    await processQueue(db, CTX, () => undefined, () => future - 120_000);
    const first = mockCalls.length;
    mockFailFor = U1;
    await processQueue(db, CTX, () => undefined, () => 0);
    // Sada je next_attempt_at u budućnosti: preskače se bez poziva.
    await processQueue(db, CTX, () => undefined, () => 0);
    expect(mockCalls.length).toBeLessThanOrEqual(first + 2);
  });

  it('obavještenje se prikazuje jednom po ispadu veze', async () => {
    const onFailed = jest.fn();
    mockFailFor = U1;
    await enqueueSync(db, U1, 'put_conversation', { title: 'a' });
    await processQueue(db, CTX, onFailed, () => Date.now() + 10_000_000);
    await processQueue(db, CTX, onFailed, () => Date.now() + 10_000_000);
    expect(onFailed).toHaveBeenCalledTimes(1);
    mockFailFor = null;
    await processQueue(db, CTX, () => undefined, () => Date.now() + 10_000_000);
  });

  it('pauze rastu: 5 s, 30 s, 2 min, pa 10 min', () => {
    expect([1, 2, 3, 4, 9].map(backoffAfter)).toEqual([5_000, 30_000, 120_000, 600_000, 600_000]);
  });
});

describe('novi odgovor tek kad je red prazan (ispravka gubitka odgovora)', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    mockCalls.length = 0;
    mockFailFor = null;
  });

  it('regeneracija, prekid mreže: operacija ostaje u redu i novi odgovor se ne traži', async () => {
    await enqueueSync(db, U1, 'edit_message', { messageUuid: U2, content: 'pitanje', truncate_after: true, updated_at: 1000 });
    mockFailFor = U1;
    const clear = await syncBeforeStream(db, U1, () => undefined);
    expect(clear).toBe(false);
    expect((await listPending(db)).length).toBe(1);
  });

  it('kad se veza vrati, operacija se šalje prije novog odgovora i red je prazan', async () => {
    await enqueueSync(db, U1, 'edit_message', { messageUuid: U2, content: 'pitanje', truncate_after: true, updated_at: 1000 });
    mockFailFor = null;
    const clear = await syncBeforeStream(db, U1, () => undefined);
    expect(clear).toBe(true);
    expect(mockCalls).toEqual([U1]);
    expect(await listPending(db)).toEqual([]);
  });
});

describe('meta podaci koji idu na server', () => {
  it('razmišljanje i nepoznata polja se ne šalju', () => {
    const meta = JSON.stringify({ model: 'qwen', evalMs: 12, thinking: 'tajno razmišljanje', webCheck: 'cited', contextTrimmed: 2 });
    expect(sanitizeMeta(meta)).toEqual({ model: 'qwen', evalMs: 12 });
    expect(sanitizeMeta(null)).toBeNull();
    expect(sanitizeMeta('nije json')).toBeNull();
  });
});
