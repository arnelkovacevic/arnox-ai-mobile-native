// Postavke konektora Kalendar: dozvole za čitanje i pisanje, zadani kalendar i izbor kalendara.
// Na serveru su SAMO postavke. Događaji, naslovi, lokacije i sadržaj kalendara nikad ne dolaze na server.
import type { DatabaseSync } from 'node:sqlite';

export const MODES = ['never', 'ask', 'always'] as const;
export type Mode = (typeof MODES)[number];

export const NAME_MAX_CHARS = 200;
export const SELECTION_MAX_ITEMS = 500;

export interface CalendarSettings {
  read_mode: Mode;
  write_mode: Mode;
  delete_mode: Mode;
  write_account: string | null;
  write_calendar: string | null;
}

export interface SelectionItem {
  account_name: string;
  calendar_name: string;
  enabled: boolean;
}

// Zadane vrijednosti: čitanje uvijek, pisanje i brisanje pitaju svaki put.
export const DEFAULT_SETTINGS: CalendarSettings = { read_mode: 'always', write_mode: 'ask', delete_mode: 'ask', write_account: null, write_calendar: null };

// Naziv (naloga ili kalendara): tekst do 200 znakova, bez kontrolnih znakova.
function cleanName(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  if (raw.length > NAME_MAX_CHARS) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return undefined;
  return raw;
}

// Starije verzije aplikacije ne šalju delete_mode: tada se zadržava postojeća vrijednost.
export type SettingsInput = Omit<CalendarSettings, 'delete_mode'> & { delete_mode?: Mode };

export type ParseResult = { ok: true; settings: SettingsInput; selection: SelectionItem[] } | { ok: false; field: string; reason: string };

// Provjera tijela PUT zahtjeva. Nepoznate vrijednosti se odbijaju, ne ignorišu se.
export function parseSettingsBody(body: unknown): ParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, field: 'body', reason: 'object' };
  const b = body as Record<string, unknown>;
  if (!(MODES as readonly unknown[]).includes(b.read_mode)) return { ok: false, field: 'read_mode', reason: 'mode' };
  if (!(MODES as readonly unknown[]).includes(b.write_mode)) return { ok: false, field: 'write_mode', reason: 'mode' };
  if (b.delete_mode !== undefined && !(MODES as readonly unknown[]).includes(b.delete_mode)) return { ok: false, field: 'delete_mode', reason: 'mode' };
  const account = cleanName(b.write_account);
  if (account === undefined) return { ok: false, field: 'write_account', reason: 'name' };
  const calendar = cleanName(b.write_calendar);
  if (calendar === undefined) return { ok: false, field: 'write_calendar', reason: 'name' };
  if (!Array.isArray(b.selection) || b.selection.length > SELECTION_MAX_ITEMS) return { ok: false, field: 'selection', reason: 'list' };
  const selection: SelectionItem[] = [];
  for (const raw of b.selection) {
    if (typeof raw !== 'object' || raw === null) return { ok: false, field: 'selection', reason: 'item' };
    const it = raw as Record<string, unknown>;
    const accountName = cleanName(it.account_name);
    const calendarName = cleanName(it.calendar_name);
    if (!accountName || !calendarName) return { ok: false, field: 'selection', reason: 'name' };
    if (typeof it.enabled !== 'boolean') return { ok: false, field: 'selection', reason: 'enabled' };
    selection.push({ account_name: accountName, calendar_name: calendarName, enabled: it.enabled });
  }
  return {
    ok: true,
    settings: {
      read_mode: b.read_mode as Mode,
      write_mode: b.write_mode as Mode,
      ...(b.delete_mode !== undefined ? { delete_mode: b.delete_mode as Mode } : {}),
      write_account: account,
      write_calendar: calendar,
    },
    selection,
  };
}

// Pristup bazi. Svaki upit je vezan za korisnika iz sesije.
export class CalendarStore {
  constructor(private readonly db: DatabaseSync) {}

  get(userId: number): { settings: CalendarSettings; selection: SelectionItem[] } {
    const row = this.db
      .prepare('SELECT read_mode, write_mode, delete_mode, write_account, write_calendar FROM calendar_settings WHERE user_id = ?')
      .get(userId) as CalendarSettings | undefined;
    const rows = this.db
      .prepare('SELECT account_name, calendar_name, enabled FROM calendar_selection WHERE user_id = ? ORDER BY account_name, calendar_name')
      .all(userId) as { account_name: string; calendar_name: string; enabled: number }[];
    return {
      settings: row ?? { ...DEFAULT_SETTINGS },
      selection: rows.map((r) => ({ account_name: r.account_name, calendar_name: r.calendar_name, enabled: r.enabled === 1 })),
    };
  }

  // Zamjena postavki i izbora korisnika u jednoj transakciji.
  save(userId: number, settings: SettingsInput, selection: SelectionItem[], now: number): void {
    const deleteMode = settings.delete_mode ?? this.get(userId).settings.delete_mode;
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare(
          `INSERT INTO calendar_settings (user_id, read_mode, write_mode, delete_mode, write_account, write_calendar, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET read_mode = excluded.read_mode, write_mode = excluded.write_mode, delete_mode = excluded.delete_mode,
             write_account = excluded.write_account, write_calendar = excluded.write_calendar, updated_at = excluded.updated_at`
        )
        .run(userId, settings.read_mode, settings.write_mode, deleteMode, settings.write_account, settings.write_calendar, now);
      this.db.prepare('DELETE FROM calendar_selection WHERE user_id = ?').run(userId);
      const ins = this.db.prepare('INSERT INTO calendar_selection (user_id, account_name, calendar_name, enabled) VALUES (?, ?, ?, ?)');
      for (const it of selection) ins.run(userId, it.account_name, it.calendar_name, it.enabled ? 1 : 0);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
