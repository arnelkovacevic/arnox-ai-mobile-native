/** @jest-environment node */
import { pullSync } from '@/sync/pull';
import { notifyConversationsChanged, subscribeConversations } from '@/chat/conversationsStore';
import { migrateDb } from '@/db/migrations';
import { openTestDb } from '@/db/testing/sqljs-adapter';

// Sinhronizacija sa servera je primijenjena (ovdje bez promjena): pretplatnici se obavijeste nakon primjene.
jest.mock('@/sync/engine', () => ({
  loadSyncContext: async () => ({ ctx: { url: 'http://x', token: 't' }, owner: '7' }),
}));
jest.mock('@/api/history', () => ({
  getChanges: async () => ({ upserted: [], deleted: [], next: null }),
  getRemoteMessages: async () => [],
}));

describe('sinhronizacija obavještava listu', () => {
  it('pullSync pozove obavještenje nakon primjene promjena', async () => {
    const db = await openTestDb();
    await migrateDb(db);
    const listener = jest.fn();
    const unsub = subscribeConversations(listener);
    await pullSync(db);
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    notifyConversationsChanged();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
