// Statusna linija u chatu: prikazuje se KATEGORIJA posla (npr. "Provjeravam kalendar…"), nikad naziv alata,
// argumente, rezultat, naslove, imena fajlova ni sadržaj. Mapiranje alat -> kategorija je na jednom mjestu (ovdje).
export const STATUS_CATEGORIES = ['time', 'calendar', 'reminders', 'contacts', 'location', 'mail', 'excel', 'pdf', 'csv', 'file', 'web', 'generic'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

// Događaj statusa: SAMO type, kind i (za alat) category.
export type StatusPayload =
  | { type: 'status'; kind: 'thinking' }
  | { type: 'status'; kind: 'queued' }
  | { type: 'status'; kind: 'tool'; category: StatusCategory };

// Alati koji rade s prilogom: kategorija zavisi od tipa priloga (ne od naziva alata).
export const ATTACHMENT_TOOL_NAMES: readonly string[] = ['describe_attachment', 'read_rows', 'read_pages', 'search_attachment'];

const MAIL_PATTERN = /mail|inbox/i;

// Kategorija za alat. `attachmentKind` je tip priloga ('pdf' | 'csv' | 'xlsx') ili null ako nije poznat.
// Nepoznat alat dobija 'generic'. Samo ime alata se gleda; nikad argumenti ni rezultat.
export function categoryForTool(toolName: string, attachmentKind: string | null): StatusCategory {
  if (ATTACHMENT_TOOL_NAMES.includes(toolName)) {
    if (attachmentKind === 'xlsx' || attachmentKind === 'xls') return 'excel';
    if (attachmentKind === 'pdf') return 'pdf';
    if (attachmentKind === 'csv') return 'csv';
    return 'file';
  }
  switch (toolName) {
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
      return MAIL_PATTERN.test(toolName) ? 'mail' : 'generic';
  }
}

export function thinkingStatus(): StatusPayload {
  return { type: 'status', kind: 'thinking' };
}

export function toolStatus(toolName: string, attachmentKind: string | null): StatusPayload {
  return { type: 'status', kind: 'tool', category: categoryForTool(toolName, attachmentKind) };
}
