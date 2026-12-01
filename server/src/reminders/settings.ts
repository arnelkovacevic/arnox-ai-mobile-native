// Postavke konektora Podsjetnici (Promemoria na iPhoneu): dozvole za čitanje i pisanje i lista za pisanje.
// Na serveru su SAMO postavke. Naslovi podsjetnika i nazivi lista nikad ne dolaze na server osim naziva
// liste za pisanje (kao kod kalendara).
import type { DatabaseSync } from 'node:sqlite';
import { MODES, type Mode } from '../calendar/settings.js';

export const LIST_NAME_MAX_CHARS = 200;

export interface ReminderSettings {
  read_mode: Mode;
  write_mode: Mode;
  write_list: string | null;
}

// Zadane vrijednosti: čitanje uvijek, pisanje pita svaki put (isto kao kalendar).
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { read_mode: 'always', write_mode: 'ask', write_list: null };

function cleanList(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  if (raw.length > LIST_NAME_MAX_CHARS) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return undefined;
  return raw;
}

export type ReminderParseResult = { ok: true; settings: ReminderSettings } | { ok: false; field: string; reason: string };

// Provjera tijela PUT zahtjeva. Nepoznate vrijednosti se odbijaju, ne ignorišu se.
export function parseRemindersBody(body: unknown): ReminderParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, field: 'body', reason: 'object' };
  const b = body as Record<string, unknown>;
  if (!(MODES as readonly unknown[]).includes(b.read_mode)) return { ok: false, field: 'read_mode', reason: 'mode' };
  if (!(MODES as readonly unknown[]).includes(b.write_mode)) return { ok: false, field: 'write_mode', reason: 'mode' };
  const list = cleanList(b.write_list);
  if (list === undefined) return { ok: false, field: 'write_list', reason: 'name' };
  return { ok: true, settings: { read_mode: b.read_mode as Mode, write_mode: b.write_mode as Mode, write_list: list } };
}

// Pristup bazi. Svaki upit je vezan za korisnika iz sesije.
export class ReminderStore {
  constructor(private readonly db: DatabaseSync) {}

  get(userId: number): ReminderSettings {
    const row = this.db
      .prepare('SELECT read_mode, write_mode, write_list FROM reminder_settings WHERE user_id = ?')
      .get(userId) as ReminderSettings | undefined;
    return row ? { read_mode: row.read_mode, write_mode: row.write_mode, write_list: row.write_list } : { ...DEFAULT_REMINDER_SETTINGS };
  }

  save(userId: number, settings: ReminderSettings, now: number): void {
    this.db
      .prepare(
        `INSERT INTO reminder_settings (user_id, read_mode, write_mode, write_list, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET read_mode = excluded.read_mode, write_mode = excluded.write_mode,
           write_list = excluded.write_list, updated_at = excluded.updated_at`
      )
      .run(userId, settings.read_mode, settings.write_mode, settings.write_list, now);
  }
}
