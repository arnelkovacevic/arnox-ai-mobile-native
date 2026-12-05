// Libreria: prilozi (slike i fajlovi) iz razgovora korisnika, najnoviji prvi. Samo prilozi koji su poslati
// u poruku (ne oni koji još čekaju slanje). Brisanje razgovora briše i priloge, pa se ni oni ne vide.
import type { DbQuery } from '@/db/query-type';

export type LibraryKind = 'pdf' | 'csv' | 'xlsx' | 'image';

export interface LibraryItem {
  serverId: number;
  kind: LibraryKind;
  name: string;
  size: number;
  createdAt: number;
  favorite: boolean;
  conversationId: number;
  conversationTitle: string;
}

export async function listLibrary(db: DbQuery, owner: string): Promise<LibraryItem[]> {
  const rows = await db.getAllAsync<{
    server_id: number;
    kind: LibraryKind;
    name: string;
    size: number;
    created_at: number;
    favorite: number;
    conversation_id: number;
    title: string;
  }>(
    `SELECT a.server_id, a.kind, a.name, a.size, a.created_at, a.favorite, a.conversation_id, c.title
       FROM attachments a
       JOIN conversations c ON c.id = a.conversation_id
      WHERE c.owner_user_id = ?
        AND EXISTS (SELECT 1 FROM message_attachments ma WHERE ma.attachment_id = a.id)
      ORDER BY a.created_at DESC, a.id DESC`,
    owner
  );
  return rows.map((r) => ({
    serverId: r.server_id,
    kind: r.kind,
    name: r.name,
    size: r.size,
    createdAt: r.created_at,
    favorite: r.favorite === 1,
    conversationId: r.conversation_id,
    conversationTitle: r.title,
  }));
}
