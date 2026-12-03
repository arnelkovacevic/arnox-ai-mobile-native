// Postavke konektora Kontakti: dozvola za čitanje (nikad / pitaj / uvijek). Na serveru su SAMO postavke.
// Imena, brojevi i e-mail adrese ostaju na telefonu i dolaze samo kao odgovor na jedan zahtjev.
import type { DatabaseSync } from 'node:sqlite';
import { MODES, type Mode } from '../calendar/settings.js';

export interface ContactSettings {
  read_mode: Mode;
}

// Zadano: čitanje pita svaki put (kao web pretraga, jer kontakti su osjetljivi).
export const DEFAULT_CONTACT_SETTINGS: ContactSettings = { read_mode: 'ask' };

export type ContactParseResult = { ok: true; settings: ContactSettings } | { ok: false; field: string; reason: string };

// Provjera tijela PUT zahtjeva. Nepoznate vrijednosti se odbijaju, ne ignorišu se.
export function parseContactsBody(body: unknown): ContactParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, field: 'body', reason: 'object' };
  const b = body as Record<string, unknown>;
  if (!(MODES as readonly unknown[]).includes(b.read_mode)) return { ok: false, field: 'read_mode', reason: 'mode' };
  return { ok: true, settings: { read_mode: b.read_mode as Mode } };
}

// Pristup bazi. Svaki upit je vezan za korisnika iz sesije.
export class ContactsStore {
  constructor(private readonly db: DatabaseSync) {}

  get(userId: number): ContactSettings {
    const row = this.db.prepare('SELECT read_mode FROM contacts_settings WHERE user_id = ?').get(userId) as ContactSettings | undefined;
    return row ? { read_mode: row.read_mode } : { ...DEFAULT_CONTACT_SETTINGS };
  }

  save(userId: number, settings: ContactSettings, now: number): void {
    this.db
      .prepare(
        `INSERT INTO contacts_settings (user_id, read_mode, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET read_mode = excluded.read_mode, updated_at = excluded.updated_at`
      )
      .run(userId, settings.read_mode, now);
  }
}
