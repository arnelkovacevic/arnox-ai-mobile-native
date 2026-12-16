// Grupisanje korištenih alata za red "Korišteno: …" iznad odgovora (čista logika, testira se u Jestu).
// Kategorije su iste kao u statusnoj liniji (server/src/status/categories.ts). Prilozi se razlikuju po tipu
// fajla koji je vraćen u rezultatu alata ("(pdf)", "(csv)", "(xlsx)"); bez toga je kategorija "prilog".
import type { ToolView } from '@/utils/interfaces';

export const TOOL_GROUPS = ['time', 'calendar', 'reminders', 'contacts', 'location', 'mail', 'excel', 'pdf', 'csv', 'file', 'web', 'generic'] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

const ATTACHMENT_TOOLS = new Set(['describe_attachment', 'read_rows', 'read_pages', 'search_attachment']);
const MAIL_PATTERN = /mail|inbox/i;
const KIND_PATTERN = /\((pdf|csv|xlsx|xls)\)/i;

// Kategorija jednog poziva alata. `result` služi samo za tip priloga.
export function toolGroupOf(name: string, result: string | null): ToolGroup {
  if (ATTACHMENT_TOOLS.has(name)) {
    const kind = KIND_PATTERN.exec(result ?? '')?.[1]?.toLowerCase();
    if (kind === 'xlsx' || kind === 'xls') return 'excel';
    if (kind === 'pdf') return 'pdf';
    if (kind === 'csv') return 'csv';
    return 'file';
  }
  switch (name) {
    case 'now':
      return 'time';
    case 'list_events':
    case 'find_free_time':
    case 'create_event':
    case 'delete_event':
      return 'calendar';
    case 'list_reminders':
    case 'create_reminder':
      return 'reminders';
    case 'search_contacts':
      return 'contacts';
    case 'get_location':
      return 'location';
    case 'web_search':
      return 'web';
    default:
      return MAIL_PATTERN.test(name) ? 'mail' : 'generic';
  }
}

// Pozivi po kategoriji, redoslijedom prvog pojavljivanja.
export function groupToolUsage(tools: ToolView[]): { group: ToolGroup; tools: ToolView[] }[] {
  const order: ToolGroup[] = [];
  const byGroup = new Map<ToolGroup, ToolView[]>();
  for (const tool of tools) {
    const group = toolGroupOf(tool.name, tool.result);
    if (!byGroup.has(group)) {
      byGroup.set(group, []);
      order.push(group);
    }
    byGroup.get(group)!.push(tool);
  }
  return order.map((group) => ({ group, tools: byGroup.get(group)! }));
}

// Skraćuje tekst za prikaz (ulaz i rezultat mogu biti dugi).
export function truncateDetail(text: string, max = 400): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
