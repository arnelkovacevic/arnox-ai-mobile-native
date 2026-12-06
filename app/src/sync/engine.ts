// Sync engine: šalje lokalne izmjene iz reda čekanja na server, po redoslijedu unutar razgovora (FIFO).
// Neuspjela operacija ostaje u redu sa brojačem pokušaja i rastućim pauzama. Korisnik dobija jednu poruku
// po ispadu veze; kad se veza vrati i operacija uspije, poruka se ponovo može prikazati.
import type { DbQuery } from '@/db/query-type';
import { listPending, markPendingFailed, removePending, type PendingRow } from '@/db/sync-pending';
import {
  getConversationIdByUuid,
  listMessageServerAttachmentIds,
  listUnsyncedMessages,
  markMessagesSynced,
  type MessageRowForSync,
} from '@/db/conversations';
import {
  deleteConversationRemote,
  HistoryApiError,
  postMessages,
  putConversation,
  putMessageEdit,
  type RemoteConversationPatch,
} from '@/api/history';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { loadAccount } from '@/storage/account';
import { pushConversationProjects, pushProjects } from './projects-sync';

// Pauze posle n-tog neuspjeha: 5 s, 30 s, 2 min, pa svakih 10 min.
// Greške za koje stavka nikad neće uspjeti (404 od servera): ne ponavljaju se.
export function isDroppableSyncError(err: unknown): boolean {
  return err instanceof HistoryApiError && err.code === 'not_found';
}

export function backoffAfter(attempts: number): number {
  if (attempts <= 1) return 5_000;
  if (attempts === 2) return 30_000;
  if (attempts === 3) return 120_000;
  return 600_000;
}

export interface SyncContext {
  url: string;
  token: string;
}

// Stanje ispada: true dok traje greška (da se poruka ne ponavlja).
let outage = false;

// Meta podaci koji se šalju serveru. Razmišljanje i ostala polja se NE šalju (whitelist).
const META_KEYS = ['model', 'totalMs', 'evalMs', 'promptEvalMs', 'loadMs', 'completionTokens', 'promptTokens', 'doneReason'] as const;

export function sanitizeMeta(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of META_KEYS) {
      const v = raw[k];
      if (typeof v === 'string' || typeof v === 'number' || v === null) out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

// attachment_ids: prilozi uz poruku (server ih veže uz poruku). Za poruku bez priloga šalje se prazan niz,
// da se eventualno obrisana veza na serveru ne bi vratila.
function batchItem(row: MessageRowForSync, attachmentIds: number[]) {
  return {
    id: row.uuid,
    role: row.role === 'bot' ? 'assistant' : 'user',
    content: row.content,
    status: 'complete',
    model: null,
    meta: sanitizeMeta(row.meta),
    created_at: row.created_at,
    attachment_ids: attachmentIds,
  };
}

// Izvršava jednu operaciju. Baca grešku ako ne uspije.
export async function executeOp(db: DbQuery, ctx: SyncContext, row: PendingRow): Promise<void> {
  const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
  const uuid = row.conversation_uuid;
  switch (row.op) {
    case 'put_conversation':
      await putConversation(ctx.url, ctx.token, uuid, payload as RemoteConversationPatch);
      return;
    case 'delete_conversation':
      await deleteConversationRemote(ctx.url, ctx.token, uuid);
      return;
    case 'upsert_messages': {
      const convId = await getConversationIdByUuid(db, uuid);
      if (convId === null) return; // razgovor je lokalno obrisan: nema šta da se šalje
      const rows = await listUnsyncedMessages(db, convId, 50);
      if (rows.length === 0) return;
      const items = await Promise.all(rows.map(async (r) => batchItem(r, await listMessageServerAttachmentIds(db, r.id))));
      await postMessages(ctx.url, ctx.token, uuid, items);
      await markMessagesSynced(db, rows.map((r) => r.uuid), Date.now());
      return;
    }
    case 'edit_message':
      // updated_at = vrijeme nastanka operacije na telefonu: stara operacija ne prepisuje noviju.
      await putMessageEdit(
        ctx.url,
        ctx.token,
        uuid,
        String(payload.messageUuid),
        String(payload.content ?? ''),
        payload.truncate_after === true,
        Number(payload.updated_at ?? 0)
      );
      return;
  }
}

export interface SyncResult {
  sent: number;
  failed: number;
}

// Obrada reda. Jedan neuspjeh blokira ostale operacije istog razgovora (FIFO), ali ne i drugih razgovora.
// onFailed se poziva najviše jednom po ispadu.
export async function processQueue(db: DbQuery, ctx: SyncContext, onFailed: () => void, now: () => number = Date.now): Promise<SyncResult> {
  const rows = await listPending(db);
  const blocked = new Set<string>();
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    if (blocked.has(row.conversation_uuid)) continue;
    if (row.next_attempt_at > now()) {
      blocked.add(row.conversation_uuid);
      continue;
    }
    try {
      await executeOp(db, ctx, row);
      await removePending(db, row.id);
      sent++;
    } catch (err) {
      // 404 od servera: stavka ne pripada korisniku ili ne postoji. Briše se iz reda, ne ponavlja se.
      if (isDroppableSyncError(err)) {
        await removePending(db, row.id);
        continue;
      }
      failed++;
      blocked.add(row.conversation_uuid);
      const attempts = row.attempts + 1;
      await markPendingFailed(db, row.id, attempts, now() + backoffAfter(attempts));
      // Neispravan token: nema smisla nastaviti sa ostalima.
      if (err instanceof HistoryApiError && err.code === 'unauthorized') break;
    }
  }
  if (failed > 0 && !outage) {
    outage = true;
    onFailed();
  }
  if (failed === 0 && sent > 0) outage = false;
  return { sent, failed };
}

// Kontekst za sinkronizaciju: adresa, token i vlasnik (korisnik). Ako nije prijavljen, vraća null.
export async function loadSyncContext(): Promise<{ ctx: SyncContext; owner: string } | null> {
  const url = getServerUrl();
  const token = await loadToken().catch(() => null);
  const account = await loadAccount().catch(() => null);
  if (!url || !token || !account) return null;
  return { ctx: { url, token }, owner: String(account.id) };
}

// Prije novog odgovora (uređivanje, regeneracija): red za razgovor mora biti prazan.
// Ako neka operacija nije potvrđena, novi odgovor se NE traži, da ne bi nastao prije odsijecanja.
// Vraća true ako je sve poslano.
export async function syncBeforeStream(db: DbQuery, conversationUuid: string, onFailed: () => void): Promise<boolean> {
  await runSync(db, onFailed);
  const rows = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM sync_pending WHERE conversation_uuid = ?', conversationUuid);
  return Number(rows[0]?.c ?? 0) === 0;
}

// Pokreće obradu reda za prijavljenog korisnika. Bez prijave ne radi ništa.
export async function runSync(db: DbQuery, onFailed: () => void): Promise<SyncResult> {
  const context = await loadSyncContext();
  if (!context) return { sent: 0, failed: 0 };
  // Projekti pa veza razgovora, pa red čekanja poruka.
  await pushProjects(db, context.ctx);
  await pushConversationProjects(db, context.ctx);
  return processQueue(db, context.ctx, onFailed);
}
