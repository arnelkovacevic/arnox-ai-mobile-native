// Izmjene razgovora na serveru (naslov, model, prikvačivanje, brisanje). Pokušaj odmah; ako ne uspije,
// operacija ide u red za čekanje (sync_pending), a sync engine je šalje kasnije.
import type { DbQuery } from '@/db/query-type';
import { getConversationUuid } from '@/db/conversations';
import { enqueueSync } from '@/db/sync-pending';
import { deleteConversationRemote, putConversation, type RemoteConversationPatch } from '@/api/history';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';

// Izmjena (naslov, model, prikvačivanje) lokalnog razgovora. Ako nije prijavljen, ništa se ne šalje.
export async function syncConversationUpdate(
  db: DbQuery,
  conversationId: number,
  patch: RemoteConversationPatch,
  onFailed: () => void
): Promise<void> {
  const uuid = await getConversationUuid(db, conversationId);
  if (!uuid) return;
  const url = getServerUrl();
  const token = await loadToken().catch(() => null);
  if (!url || !token) return;
  try {
    await putConversation(url, token, uuid, patch);
  } catch {
    await enqueueSync(db, uuid, 'put_conversation', patch).catch(() => undefined);
    onFailed();
  }
}

// Brisanje razgovora na serveru. UUID se uzima prije lokalnog brisanja.
export async function syncConversationDelete(db: DbQuery, uuid: string | null, onFailed: () => void): Promise<void> {
  if (!uuid) return;
  const url = getServerUrl();
  const token = await loadToken().catch(() => null);
  if (!url || !token) return;
  try {
    await deleteConversationRemote(url, token, uuid);
  } catch {
    await enqueueSync(db, uuid, 'delete_conversation', {}).catch(() => undefined);
    onFailed();
  }
}
