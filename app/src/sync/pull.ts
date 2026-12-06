// Povlačenje promjena sa servera (GET /conversations/changes). Lokalna baza je keš; server je izvor istine,
// osim za stavke koje su još u redu čekanja (lokalna izmjena pobjeđuje i šalje se).
import type { DbQuery } from '@/db/query-type';
import { deleteConversationByUuid, getConversationIdByUuid, getLastSyncAt, insertSyncedConversation, applyRemoteAttachments, getMessageIdByUuid, insertSyncedMessage, setLastSyncAt, updateSyncedConversation, updateSyncedMessageContent } from '@/db/conversations';
import { getRemoteMessages, getChanges, type RemoteChange } from '@/api/history';
import type { SyncContext } from './engine';
import { notifyConversationsChanged } from '@/chat/conversationsStore';
import { loadSyncContext } from './engine';
import { pullProjects } from './projects-sync';
import { setConversationProjectFromRemote } from '@/db/projects';

// Ima li stavki u redu čekanja za ovaj razgovor (tada lokalna izmjena pobjeđuje).
async function hasPending(db: DbQuery, uuid: string): Promise<boolean> {
  const rows = await db.getAllAsync<{ c: number }>('SELECT COUNT(*) AS c FROM sync_pending WHERE conversation_uuid = ?', uuid);
  return Number(rows[0]?.c ?? 0) > 0;
}

// Poruke sa servera: dodaju se ako ne postoje (po UUID-u). Razmišljanje nije na serveru.
async function applyMessages(db: DbQuery, ctx: SyncContext, convId: number, uuid: string): Promise<void> {
  const messages = await getRemoteMessages(ctx.url, ctx.token, uuid);
  for (const m of messages) {
    if (m.role === 'system') continue;
    // Status poruke (complete, stopped, error, timeout) ide uz metapodatke, da prikaz zna šta da pokaže.
    const meta = { ...((m.meta as Record<string, unknown> | null) ?? {}), status: m.status } as never;
    await insertSyncedMessage(db, convId, m.id, m.role === 'assistant' ? 'bot' : 'user', m.content, m.created_at, meta);
    if (m.role === 'assistant') await updateSyncedMessageContent(db, m.id, m.content, meta);
    // Prilozi uz poruku (bez teksta): veza se dopunjuje, postojeći lokalni zapisi ostaju.
    const localId = await getMessageIdByUuid(db, m.id);
    if (localId !== null && m.attachments && m.attachments.length > 0) {
      await applyRemoteAttachments(db, convId, localId, m.attachments);
    }
  }
}

async function applyUpserted(db: DbQuery, ctx: SyncContext, owner: string, change: RemoteChange): Promise<void> {
  if (await hasPending(db, change.id)) return;
  const local = await getConversationIdByUuid(db, change.id);
  const row = {
    title: change.title,
    model: change.model,
    pinned: change.pinned === 1,
    createdAt: change.updated_at,
    updatedAt: change.updated_at,
  };
  if (local === null) {
    const convId = await insertSyncedConversation(db, owner, change.id, row);
    await setConversationProjectFromRemote(db, change.id, change.project_id ?? null);
    await applyMessages(db, ctx, convId, change.id);
  } else {
    await updateSyncedConversation(db, change.id, row);
    await setConversationProjectFromRemote(db, change.id, change.project_id ?? null);
    await applyMessages(db, ctx, local, change.id);
  }
}

async function applyDeleted(db: DbQuery, id: string): Promise<void> {
  if (await hasPending(db, id)) return;
  await deleteConversationByUuid(db, id);
}

// Povlačenje svih promjena od zadnjeg pregleda (po stranicama). Kursor se čuva po korisniku.
export async function pullChanges(db: DbQuery, ctx: SyncContext, owner: string): Promise<void> {
  let since = await getLastSyncAt(db, owner);
  for (let page = 0; page < 100; page++) {
    const res = await getChanges(ctx.url, ctx.token, since);
    for (const up of res.upserted) await applyUpserted(db, ctx, owner, up);
    for (const id of res.deleted) await applyDeleted(db, id);
    const maxSeen = res.upserted.reduce((m, u) => Math.max(m, u.updated_at), since);
    if (res.next === null) {
      await setLastSyncAt(db, owner, maxSeen);
      return;
    }
    since = res.next;
    await setLastSyncAt(db, owner, since);
  }
}

// Povlačenje za prijavljenog korisnika. Bez prijave ne radi ništa.
export async function pullSync(db: DbQuery): Promise<void> {
  const context = await loadSyncContext();
  if (!context) return;
  // Projekti pa razgovori: veza razgovora traži projekat koji je već lokalno.
  // Greška u projektima ne smije da zaustavi povlačenje razgovora (npr. nema mreže).
  await pullProjects(db, context.ctx, context.owner).catch(() => undefined);
  await pullChanges(db, context.ctx, context.owner);
  // Obavještenje tek nakon što su promjene primijenjene u bazi.
  notifyConversationsChanged();
}
