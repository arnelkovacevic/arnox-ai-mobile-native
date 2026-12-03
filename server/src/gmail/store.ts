// Baza za Gmail vezu: šifrovani refresh token (samo šifrat, nikad plaintext) i jednokratni ticketi.
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

// Ticket važi 5 minuta i koristi se jednom.
export const TICKET_TTL_MS = 5 * 60_000;

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export interface GmailConnection {
  email: string | null;
  connected_at: number;
}

export class GmailStore {
  constructor(private readonly db: DatabaseSync) {}

  // Podaci o vezi bez tokena (za status).
  connection(userId: number): GmailConnection | null {
    const row = this.db.prepare('SELECT email, connected_at FROM gmail_accounts WHERE user_id = ?').get(userId) as GmailConnection | undefined;
    return row ?? null;
  }

  // Šifrovani refresh token (ili null). Dešifruje ga samo servis, kad treba da opozove token.
  tokenCipher(userId: number): string | null {
    const row = this.db.prepare('SELECT refresh_token_enc FROM gmail_accounts WHERE user_id = ?').get(userId) as { refresh_token_enc: string } | undefined;
    return row ? row.refresh_token_enc : null;
  }

  save(userId: number, email: string | null, cipher: string, now: number): void {
    this.db
      .prepare(
        `INSERT INTO gmail_accounts (user_id, email, refresh_token_enc, connected_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, refresh_token_enc = excluded.refresh_token_enc,
           connected_at = excluded.connected_at, updated_at = excluded.updated_at`
      )
      .run(userId, email, cipher, now, now);
  }

  remove(userId: number): void {
    this.db.prepare('DELETE FROM gmail_accounts WHERE user_id = ?').run(userId);
  }

  // Novi jednokratni ticket. Vraća tekst koji ide u URL (u bazi je samo otisak).
  createTicket(userId: number, now: number): string {
    const ticket = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM oauth_tickets WHERE expires_at <= ?').run(now);
    this.db.prepare('INSERT INTO oauth_tickets (ticket_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(ticket), userId, now + TICKET_TTL_MS);
    return ticket;
  }

  // Potrošnja ticketa: vraća userId ako je važeći, i uvijek ga briše.
  consumeTicket(ticket: string, now: number): number | null {
    const hash = sha256(ticket);
    const row = this.db.prepare('SELECT user_id, expires_at FROM oauth_tickets WHERE ticket_hash = ?').get(hash) as
      | { user_id: number; expires_at: number }
      | undefined;
    this.db.prepare('DELETE FROM oauth_tickets WHERE ticket_hash = ?').run(hash);
    if (!row || row.expires_at <= now) return null;
    return row.user_id;
  }
}
