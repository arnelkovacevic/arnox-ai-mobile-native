// Lista razgovora prijavljenog korisnika, osvježava se odmah pri svakoj promjeni (vidi conversationsStore).
// Lista se ne čita samo pri montiranju: svaka promjena verzije ponovo učitava podatke iz lokalne baze.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { DbQuery } from '@/db/query-type';
import { listConversations, type ListedConversation } from '@/db/conversations';
import { loadAccount } from '@/storage/account';
import { getConversationsVersion, subscribeConversations } from './conversationsStore';

// Učitavanje liste za prijavljenog korisnika (bez prijave: prazno).
export async function loadConversationList(db: DbQuery, query: string): Promise<ListedConversation[]> {
  const acc = await loadAccount().catch(() => null);
  return acc ? listConversations(db, String(acc.id), query) : [];
}

export function useConversations(db: DbQuery, query: string): ListedConversation[] {
  const version = useSyncExternalStore(subscribeConversations, getConversationsVersion, getConversationsVersion);
  const [items, setItems] = useState<ListedConversation[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadConversationList(db, query)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [db, query, version]);

  return items;
}
