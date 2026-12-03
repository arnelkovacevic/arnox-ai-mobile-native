// Postavke konektora Pozicija: samo dozvola za čitanje (nikad / pitaj / uvijek). Koordinate se ne čuvaju na serveru.
import type { DatabaseSync } from 'node:sqlite';
import { MODES, type Mode } from '../calendar/settings.js';

export interface LocationSettings {
  read_mode: Mode;
}

// Zadano: pozicija se traži tek uz potvrdu korisnika.
export const DEFAULT_LOCATION_SETTINGS: LocationSettings = { read_mode: 'ask' };

export type LocationParseResult = { ok: true; settings: LocationSettings } | { ok: false; field: string; reason: string };

// Provjera tijela PUT zahtjeva. Nepoznate vrijednosti se odbijaju, ne ignorišu se.
export function parseLocationBody(body: unknown): LocationParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, field: 'body', reason: 'object' };
  const b = body as Record<string, unknown>;
  if (!(MODES as readonly unknown[]).includes(b.read_mode)) return { ok: false, field: 'read_mode', reason: 'mode' };
  return { ok: true, settings: { read_mode: b.read_mode as Mode } };
}

// Pristup bazi. Svaki upit je vezan za korisnika iz sesije.
export class LocationStore {
  constructor(private readonly db: DatabaseSync) {}

  get(userId: number): LocationSettings {
    const row = this.db.prepare('SELECT read_mode FROM location_settings WHERE user_id = ?').get(userId) as LocationSettings | undefined;
    return row ? { read_mode: row.read_mode } : { ...DEFAULT_LOCATION_SETTINGS };
  }

  save(userId: number, settings: LocationSettings, now: number): void {
    this.db
      .prepare(
        `INSERT INTO location_settings (user_id, read_mode, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET read_mode = excluded.read_mode, updated_at = excluded.updated_at`
      )
      .run(userId, settings.read_mode, now);
  }
}
