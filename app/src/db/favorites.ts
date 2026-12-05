// Omiljeni prilozi (slike, fajlovi). Prilog se označava po serverskom ID-u, jer ga pregled slike zna.
import type { DbQuery } from '@/db/query-type';

export async function isAttachmentFavorite(db: DbQuery, serverId: number): Promise<boolean> {
  const rows = await db.getAllAsync<{ favorite: number }>('SELECT favorite FROM attachments WHERE server_id = ?', serverId);
  return rows[0]?.favorite === 1;
}

// Naziv i stanje omiljenog priloga (za izbornik pregleda slike).
export async function getAttachmentInfo(db: DbQuery, serverId: number): Promise<{ name: string; favorite: boolean } | null> {
  const rows = await db.getAllAsync<{ name: string; favorite: number }>('SELECT name, favorite FROM attachments WHERE server_id = ?', serverId);
  const r = rows[0];
  return r ? { name: r.name, favorite: r.favorite === 1 } : null;
}

export async function setAttachmentFavorite(db: DbQuery, serverId: number, on: boolean): Promise<void> {
  await db.runAsync('UPDATE attachments SET favorite = ? WHERE server_id = ?', on ? 1 : 0, serverId);
}
