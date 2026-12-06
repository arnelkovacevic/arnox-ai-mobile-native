// Projekti i veza razgovora sa serverom. Lokalna baza ostaje keš (radi i bez mreže); promjene koje nisu
// poslate ostaju označene (dirty) i šalju se pri sljedećoj sinhronizaciji. Server je izvor istine za povučene podatke.
import type { DbQuery } from '@/db/query-type';
import { getConversationUuid } from '@/db/conversations';
import {
  applyRemoteProject,
  conversationProjectsToPush,
  markConversationProjectSynced,
  markProjectSynced,
  projectsToPush,
  removeMissingRemoteProjects,
  removeProjectRow,
} from '@/db/projects';
import { deleteRemoteProject, getRemoteProjects, putRemoteProject } from '@/api/projects';
import { putConversation } from '@/api/history';
import { newUuid } from './uuid';
import type { SyncContext } from './engine';

// Lokalna izmjena projekata (ime, upute, brisanje) ide na server.
export async function pushProjects(db: DbQuery, ctx: SyncContext): Promise<void> {
  for (const p of await projectsToPush(db)) {
    try {
      if (p.deleted) {
        if (p.remoteId) await deleteRemoteProject(ctx.url, ctx.token, p.remoteId);
        await removeProjectRow(db, p.id);
      } else {
        const remoteId = p.remoteId ?? newUuid();
        await putRemoteProject(ctx.url, ctx.token, remoteId, p.name, p.instructions);
        await markProjectSynced(db, p.id, remoteId);
      }
    } catch {
      // Ostaje označeno; pokušaj se ponavlja pri sljedećoj sinhronizaciji.
    }
  }
}

// Veza razgovora sa projektom ide na server. Ako projekat još nije poslat, veza čeka.
export async function pushConversationProjects(db: DbQuery, ctx: SyncContext): Promise<void> {
  for (const item of await conversationProjectsToPush(db)) {
    if (item.projectLocalId !== null && item.projectRemoteId === null) continue;
    const uuid = await getConversationUuid(db, item.conversationId).catch(() => null);
    if (!uuid) {
      await markConversationProjectSynced(db, item.conversationId, item.projectRemoteId);
      continue;
    }
    try {
      await putConversation(ctx.url, ctx.token, uuid, { projectId: item.projectRemoteId });
      await markConversationProjectSynced(db, item.conversationId, item.projectRemoteId);
    } catch {
      // Ostaje označeno; pokušaj se ponavlja pri sljedećoj sinhronizaciji.
    }
  }
}

// Projekti sa servera: dodaje nove, osvježava nepromijenjene i briše lokalne koje su obrisane na drugom uređaju.
export async function pullProjects(db: DbQuery, ctx: SyncContext, owner: string): Promise<void> {
  const list = await getRemoteProjects(ctx.url, ctx.token);
  for (const p of list) await applyRemoteProject(db, owner, p.id, p.name, p.instructions);
  await removeMissingRemoteProjects(db, owner, list.map((p) => p.id));
}
