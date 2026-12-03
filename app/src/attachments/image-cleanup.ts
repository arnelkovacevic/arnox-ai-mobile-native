// Pravila brisanja slika: brisanje poruke briše njene slike, brisanje razgovora briše sve njegove slike.
// Brišu se: prilog na serveru, lokalna kopija i lokalni zapis. Greška na serveru ne zaustavlja lokalno brisanje.
import type { DbQuery } from '@/db/query-type';
import { deleteAttachment } from '@/api/attachments';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { deleteLocalImage } from '@/attachments/image-files';
import { deleteAttachmentRow } from '@/db/conversations';

export interface ImageRef {
  id: number; // lokalni id priloga
  serverId: number; // id priloga na serveru
}

// Slike priloženih uz date poruke.
export async function imagesOfMessages(db: DbQuery, messageIds: number[]): Promise<ImageRef[]> {
  if (messageIds.length === 0) return [];
  const marks = messageIds.map(() => '?').join(',');
  return db.getAllAsync<ImageRef>(
    `SELECT DISTINCT a.id AS id, a.server_id AS serverId FROM attachments a
       JOIN message_attachments ma ON ma.attachment_id = a.id
      WHERE a.kind = 'image' AND ma.message_id IN (${marks})`,
    ...messageIds
  );
}

// Slike svih poruka razgovora (za brisanje razgovora).
export async function imagesOfConversation(db: DbQuery, conversationId: number): Promise<ImageRef[]> {
  return db.getAllAsync<ImageRef>(
    "SELECT id AS id, server_id AS serverId FROM attachments WHERE conversation_id = ? AND kind = 'image'",
    conversationId
  );
}

// Slike poruka čiji je id veći od (ili jednak, ako je inclusive) date poruke.
export async function imagesAfterMessage(db: DbQuery, conversationId: number, messageId: number, inclusive: boolean): Promise<ImageRef[]> {
  const op = inclusive ? '>=' : '>';
  const ids = await db.getAllAsync<{ id: number }>(`SELECT id FROM messages WHERE conversation_id = ? AND id ${op} ?`, conversationId, messageId);
  return imagesOfMessages(
    db,
    ids.map((r) => r.id)
  );
}

// Brisanje slika: server (ako je dostupan), lokalna kopija, pa lokalni zapis.
export async function purgeImages(db: DbQuery, refs: ImageRef[], serverUrl: string | null, token: string | null): Promise<void> {
  for (const ref of refs) {
    if (serverUrl && token) {
      try {
        await deleteAttachment(serverUrl, token, ref.serverId);
      } catch {
        // Nema veze ili već obrisano na serveru: lokalno se ipak briše.
      }
    }
    await deleteLocalImage(ref.serverId).catch(() => undefined);
    await deleteAttachmentRow(db, ref.id);
  }
}

// Isto kao purgeImages, ali uzima vjerodajnice sa uređaja (za pozive iz hook-a i menija).
export async function purgeImagesNow(db: DbQuery, refs: ImageRef[]): Promise<void> {
  if (refs.length === 0) return;
  const serverUrl = getServerUrl();
  const token = await loadToken().catch(() => null);
  await purgeImages(db, refs, serverUrl, token);
}
