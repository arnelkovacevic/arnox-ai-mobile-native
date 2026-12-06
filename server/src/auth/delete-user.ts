// Brisanje test računa. Samo za test račune: račun vlasnika se ne može obrisati.
// Plan (šta će biti obrisano) se računa bez brisanja. Brisanje ide u transakciji po bazi.
// Sadržaj poruka, priloga i e-mail se ne ispisuju u dnevnik (samo ID korisnika).
import type { AccountStore } from './store.js';
import type { AttachmentStore } from '../attachments/store.js';

// Račun vlasnika aplikacije: ne briše se nikad, ni uz potvrdu.
// E-mail vlasnika dolazi iz OWNER_EMAIL (server/.env ili izvoz u shell). Bez te vrijednosti brisanje se odbija.
export function ownerEmailFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  return (env.OWNER_EMAIL ?? '').trim().toLowerCase();
}

export interface DeletionCounts {
  sessions: number;
  loginAttempts: number;
  conversations: number;
  messages: number;
  messageAttachments: number;
  deletedConversations: number;
  attachments: number;
}

export type DeletionPlan =
  | { ok: true; userId: number; counts: DeletionCounts }
  | { ok: false; reason: 'not_found' | 'owner' | 'owner_not_configured' };

// Ispravno potvrđivanje: tačan e-mail (bez razlike u velikim slovima na krajevima).
export function confirmationMatches(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase() && email.trim().length > 0;
}

function count(accounts: AccountStore, sql: string, ...params: (string | number)[]): number {
  const row = accounts.database().prepare(sql).get(...params) as { c: number };
  return Number(row.c);
}

// Računa šta bi bilo obrisano za korisnika (bez brisanja).
export function planUserDeletion(
  accounts: AccountStore,
  attachments: AttachmentStore,
  email: string,
  ownerEmail: string = ownerEmailFromEnv(),
): DeletionPlan {
  // Bez vlasnika nije moguće znati šta se smije brisati: sve se odbija.
  if (!ownerEmail) return { ok: false, reason: 'owner_not_configured' };
  const normalized = email.trim().toLowerCase();
  if (normalized === ownerEmail.trim().toLowerCase()) return { ok: false, reason: 'owner' };
  const user = accounts.findUserByEmail(normalized);
  if (!user) return { ok: false, reason: 'not_found' };
  const id = user.id;
  return {
    ok: true,
    userId: id,
    counts: {
      sessions: count(accounts, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', id),
      loginAttempts: count(accounts, 'SELECT COUNT(*) AS c FROM login_attempts WHERE email = ?', normalized),
      conversations: count(accounts, 'SELECT COUNT(*) AS c FROM conversations WHERE user_id = ?', id),
      messages: count(accounts, 'SELECT COUNT(*) AS c FROM messages WHERE user_id = ?', id),
      messageAttachments: count(accounts, 'SELECT COUNT(*) AS c FROM message_attachments WHERE user_id = ?', id),
      deletedConversations: count(accounts, 'SELECT COUNT(*) AS c FROM deleted_conversations WHERE user_id = ?', id),
      attachments: attachments.countForOwner(id),
    },
  };
}

// Brisanje: prvo veze i poruke, pa razgovori, sesije i sam račun (u jednoj transakciji u bazi računa),
// zatim prilozi u bazi priloga (druga baza, zasebna transakcija).
export function executeUserDeletion(accounts: AccountStore, attachments: AttachmentStore, userId: number, email: string): void {
  const db = accounts.database();
  db.exec('BEGIN;');
  try {
    db.prepare('DELETE FROM message_attachments WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM messages WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM deleted_conversations WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM login_attempts WHERE email = ?').run(email.trim().toLowerCase());
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  attachments.deleteAllForOwner(userId);
}
