// Grupisanje razgovora za drawer: Prikvačeno, Danas, Juče, Ranije. Čista logika (testira se u Jestu).
import type { ListedConversation } from '@/db/conversations';

export type SectionKey = 'pinned' | 'today' | 'yesterday' | 'earlier';

export interface Section {
  key: SectionKey;
  items: ListedConversation[];
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// Ulaz je već sortiran (prikvačeni prvo, pa po aktivnosti). Vraća samo neprazne odjeljke.
export function groupConversations(items: ListedConversation[], now: Date): Section[] {
  const today = startOfDay(now);
  const yesterday = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const pinned: ListedConversation[] = [];
  const todayItems: ListedConversation[] = [];
  const yesterdayItems: ListedConversation[] = [];
  const earlier: ListedConversation[] = [];

  for (const item of items) {
    if (item.pinned) {
      pinned.push(item);
    } else if (item.updatedAt >= today) {
      todayItems.push(item);
    } else if (item.updatedAt >= yesterday) {
      yesterdayItems.push(item);
    } else {
      earlier.push(item);
    }
  }

  const sections: Section[] = [
    { key: 'pinned', items: pinned },
    { key: 'today', items: todayItems },
    { key: 'yesterday', items: yesterdayItems },
    { key: 'earlier', items: earlier },
  ];
  return sections.filter((s) => s.items.length > 0);
}
