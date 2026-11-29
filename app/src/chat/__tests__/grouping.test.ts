/** @jest-environment node */
import { groupConversations } from '@/chat/grouping';

const now = new Date(2026, 10, 29, 15, 0, 0); // 29.11.2026. 15:00 (lokalno)
const at = (d: Date) => d.getTime();
const DAY = 86400000;

describe('groupConversations', () => {
  it('dijeli na danas, juče i ranije', () => {
    const items = [
      { id: 1, title: 'a', pinned: false, updatedAt: at(new Date(2026, 10, 29, 9)) },
      { id: 2, title: 'b', pinned: false, updatedAt: at(new Date(2026, 10, 28, 23, 59)) },
      { id: 3, title: 'c', pinned: false, updatedAt: at(new Date(2026, 10, 27, 10)) },
    ];
    const sections = groupConversations(items, now);
    expect(sections.map((s) => s.key)).toEqual(['today', 'yesterday', 'earlier']);
    expect(sections[0].items.map((i) => i.id)).toEqual([1]);
    expect(sections[1].items.map((i) => i.id)).toEqual([2]);
    expect(sections[2].items.map((i) => i.id)).toEqual([3]);
  });

  it('prikvačeni razgovori idu u prvi odjeljak bez obzira na datum', () => {
    const items = [
      { id: 1, title: 'stari prikvačen', pinned: true, updatedAt: at(new Date(2026, 0, 1)) },
      { id: 2, title: 'danas', pinned: false, updatedAt: at(new Date(2026, 10, 29, 8)) },
    ];
    const sections = groupConversations(items, now);
    expect(sections[0].key).toBe('pinned');
    expect(sections[0].items[0].id).toBe(1);
  });

  it('prazni odjeljci se ne prikazuju', () => {
    expect(groupConversations([], now)).toEqual([]);
    const only = [{ id: 1, title: 'x', pinned: false, updatedAt: at(new Date(2026, 10, 29, 1)) }];
    expect(groupConversations(only, now).map((s) => s.key)).toEqual(['today']);
  });

  it('granica ponoći: 00:00 danas je danas, 23:59 juče je juče', () => {
    const midnight = new Date(2026, 10, 29, 0, 0, 0).getTime();
    const beforeMidnight = midnight - 60000;
    const sections = groupConversations(
      [
        { id: 1, title: 'a', pinned: false, updatedAt: midnight },
        { id: 2, title: 'b', pinned: false, updatedAt: beforeMidnight },
      ],
      now
    );
    expect(sections.find((s) => s.key === 'today')?.items[0].id).toBe(1);
    expect(sections.find((s) => s.key === 'yesterday')?.items[0].id).toBe(2);
    expect(DAY).toBeGreaterThan(0);
  });
});
