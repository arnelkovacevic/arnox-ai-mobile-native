// Podaci za ekrane projekata: vlasnik (prijavljeni korisnik), lista projekata i razgovori jednog projekta.
// Osvježavanje ide preko istog obavještenja kao lista razgovora (conversationsStore).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSQLiteContext } from '@/db';
import type { ListedConversation } from '@/db/conversations';
import { getProject, listProjectConversations, listProjects, type ProjectRow } from '@/db/projects';
import { loadAccount } from '@/storage/account';
import { getConversationsVersion, subscribeConversations } from '@/chat/conversationsStore';

// Id prijavljenog korisnika kao tekst (kao kod razgovora); null dok se ne učita ili nema računa.
export function useOwner(): { owner: string | null; ready: boolean } {
  const [state, setState] = useState<{ owner: string | null; ready: boolean }>({ owner: null, ready: false });
  useEffect(() => {
    let alive = true;
    loadAccount()
      .catch(() => null)
      .then((acc) => {
        if (alive) setState({ owner: acc ? String(acc.id) : null, ready: true });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function useProjects(owner: string | null): ProjectRow[] {
  const db = useSQLiteContext();
  const version = useSyncExternalStore(subscribeConversations, getConversationsVersion, getConversationsVersion);
  const [items, setItems] = useState<ProjectRow[]>([]);
  useEffect(() => {
    let alive = true;
    if (owner === null) return;
    listProjects(db, owner)
      .then((rows) => {
        if (alive) setItems(rows);
      })
      .catch(() => {
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
    };
  }, [db, owner, version]);
  // Bez vlasnika (nije prijavljen) nema projekata; stara lista se ne prikazuje.
  return owner === null ? [] : items;
}

// Jedan projekat (null: nije pronađen ili se još učitava) i njegovi razgovori.
export function useProject(owner: string | null, projectId: number): { project: ProjectRow | null; chats: ListedConversation[]; loaded: boolean } {
  const db = useSQLiteContext();
  const version = useSyncExternalStore(subscribeConversations, getConversationsVersion, getConversationsVersion);
  const [state, setState] = useState<{ project: ProjectRow | null; chats: ListedConversation[]; loaded: boolean }>({
    project: null,
    chats: [],
    loaded: false,
  });
  useEffect(() => {
    let alive = true;
    if (owner === null) return;
    Promise.all([getProject(db, projectId), listProjectConversations(db, owner, projectId)])
      .then(([project, chats]) => {
        if (alive) setState({ project, chats, loaded: true });
      })
      .catch(() => {
        if (alive) setState({ project: null, chats: [], loaded: true });
      });
    return () => {
      alive = false;
    };
  }, [db, owner, projectId, version]);
  return state;
}
