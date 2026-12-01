// Red za čekanje: operacije koje nisu stigle na server (greška mreže ili servera). Obrađuje ih sync engine,
// po redoslijedu unutar razgovora (FIFO). Operacije su idempotentne na serveru.
import type { DbQuery } from '@/db/query-type';

export type PendingOp = 'put_conversation' | 'delete_conversation' | 'upsert_messages' | 'edit_message';

export interface PendingRow {
  id: number;
  conversation_uuid: string;
  op: PendingOp;
  payload_json: string;
  attempts: number;
  next_attempt_at: number;
}

export async function enqueueSync(db: DbQuery, conversationUuid: string, op: PendingOp, payload: object = {}): Promise<void> {
  await db.runAsync(
    'INSERT INTO sync_pending (conversation_uuid, op, payload_json) VALUES (?, ?, ?)',
    conversationUuid,
    op,
    JSON.stringify(payload)
  );
}

export async function countPending(db: DbQuery): Promise<number> {
  const rows = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM sync_pending');
  return Number(rows[0]?.c ?? 0);
}

// Svi zapisi reda, najstariji prvi (FIFO).
export async function listPending(db: DbQuery): Promise<PendingRow[]> {
  return db.getAllAsync<PendingRow>(
    'SELECT id, conversation_uuid, op, payload_json, attempts, next_attempt_at FROM sync_pending ORDER BY id ASC'
  );
}

export async function removePending(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('DELETE FROM sync_pending WHERE id = ?', id);
}

export async function markPendingFailed(db: DbQuery, id: number, attempts: number, nextAttemptAt: number): Promise<void> {
  await db.runAsync('UPDATE sync_pending SET attempts = ?, next_attempt_at = ? WHERE id = ?', attempts, nextAttemptAt, id);
}
