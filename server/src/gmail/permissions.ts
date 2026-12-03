// Dozvole po Gmail alatu (kao na slici 33): blocked = sakriven, ask = pita prije poziva (zadano), always = bez pitanja.
import type { DatabaseSync } from 'node:sqlite';

export const TOOL_MODES = ['blocked', 'ask', 'always'] as const;
export type ToolMode = (typeof TOOL_MODES)[number];

// Svi Gmail alati sa slika 31–32. Sve je "ask" dok korisnik ne promijeni.
export const GMAIL_TOOL_NAMES = [
  'search_emails',
  'get_email_message',
  'get_thread',
  'send_email_message',
  'create_draft_email',
  'get_draft_email',
  'update_draft_email',
  'delete_draft_email',
  'forward_email',
  'reply_to_email',
  'list_labels',
  'create_label',
  'update_label',
  'delete_label',
  'modify_message_labels',
  'remove_labels_from_message',
  'remove_labels_from_thread',
  'move_message_to_trash',
  'move_thread_to_trash',
  'remove_message_from_trash',
  'remove_thread_from_trash',
  'unmark_message_spam',
  'unmark_thread_spam',
  'apply_sensitive_label_message',
  'apply_sensitive_label_thread',
] as const;
export type GmailToolName = (typeof GMAIL_TOOL_NAMES)[number];

export function isGmailTool(name: string): name is GmailToolName {
  return (GMAIL_TOOL_NAMES as readonly string[]).includes(name);
}

export class GmailToolPermissions {
  constructor(private readonly db: DatabaseSync) {}

  // Sve dozvole za korisnika (nedostajući alati su "ask").
  all(userId: number): Record<GmailToolName, ToolMode> {
    const rows = this.db.prepare('SELECT tool, mode FROM gmail_tool_permissions WHERE user_id = ?').all(userId) as { tool: string; mode: ToolMode }[];
    const out = {} as Record<GmailToolName, ToolMode>;
    for (const name of GMAIL_TOOL_NAMES) out[name] = 'ask';
    for (const r of rows) if (isGmailTool(r.tool)) out[r.tool] = r.mode;
    return out;
  }

  set(userId: number, tool: GmailToolName, mode: ToolMode, now: number): void {
    this.db
      .prepare(
        `INSERT INTO gmail_tool_permissions (user_id, tool, mode, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, tool) DO UPDATE SET mode = excluded.mode, updated_at = excluded.updated_at`
      )
      .run(userId, tool, mode, now);
  }
}
