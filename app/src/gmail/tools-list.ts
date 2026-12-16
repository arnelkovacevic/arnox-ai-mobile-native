// Imena Gmail alata kao na slikama 31–32 (ista lista kao na serveru: server/src/gmail/permissions.ts).
// Prikazani nazivi su u i18n (vidi gmailToolTitleKey).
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

// Prikazani naziv alata je prijevod: ključ "gmailTool_<ime alata>" u locales fajlovima (4 jezika).
export function gmailToolTitleKey(name: (typeof GMAIL_TOOL_NAMES)[number]): `gmailTool_${(typeof GMAIL_TOOL_NAMES)[number]}` {
  return `gmailTool_${name}`;
}
