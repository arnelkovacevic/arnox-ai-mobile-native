// Postavke alata po korisniku (Postavke → Alati): pristup web pretrazi (nikad / pitaj / uvijek) i uključenost
// alata vrijeme, računanje i prilozi. Čuva se jedan red po korisniku; nevažeće vrijednosti se odbijaju.
import type { DatabaseSync } from 'node:sqlite';

export const WEB_ACCESS = ['never', 'ask', 'always'] as const;
export type WebAccess = (typeof WEB_ACCESS)[number];

export const WEB_USE = ['auto', 'always'] as const;
export type WebUse = (typeof WEB_USE)[number];

export interface ToolSettings {
  // never: web pretraga nije ponuđena modelu. ask: pita prije svake pretrage. always: pretražuje bez pitanja.
  web_access: WebAccess;
  // auto: model odlučuje kad mu treba web. always: za aktuelne podatke uvijek ide na web.
  web_use: WebUse;
  now_enabled: boolean;
  calc_enabled: boolean;
  attachments_enabled: boolean;
}

// Zadano: web pita svaki put; svi ostali alati su uključeni.
export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  web_access: 'ask',
  web_use: 'auto',
  now_enabled: true,
  calc_enabled: true,
  attachments_enabled: true,
};

export type ToolParseResult = { ok: true; settings: ToolSettings } | { ok: false; field: string };

const BOOL_FIELDS = ['now_enabled', 'calc_enabled', 'attachments_enabled'] as const;

// Provjera tijela PUT zahtjeva: tačno ova polja, tačni tipovi.
export function parseToolSettingsBody(body: unknown): ToolParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, field: 'body' };
  const b = body as Record<string, unknown>;
  if (!(WEB_ACCESS as readonly unknown[]).includes(b.web_access)) return { ok: false, field: 'web_access' };
  if (!(WEB_USE as readonly unknown[]).includes(b.web_use)) return { ok: false, field: 'web_use' };
  for (const key of BOOL_FIELDS) {
    if (typeof b[key] !== 'boolean') return { ok: false, field: key };
  }
  return {
    ok: true,
    settings: {
      web_access: b.web_access as WebAccess,
      web_use: b.web_use as WebUse,
      now_enabled: b.now_enabled as boolean,
      calc_enabled: b.calc_enabled as boolean,
      attachments_enabled: b.attachments_enabled as boolean,
    },
  };
}

// Pristup bazi. Svaki upit je vezan za korisnika iz sesije.
export class ToolSettingsStore {
  constructor(private readonly db: DatabaseSync) {}

  get(userId: number): ToolSettings {
    const row = this.db
      .prepare('SELECT web_access, web_use, now_enabled, calc_enabled, attachments_enabled FROM tool_settings WHERE user_id = ?')
      .get(userId) as
      | { web_access: WebAccess; web_use: WebUse; now_enabled: number; calc_enabled: number; attachments_enabled: number }
      | undefined;
    if (!row) return { ...DEFAULT_TOOL_SETTINGS };
    return {
      web_access: row.web_access,
      web_use: row.web_use,
      now_enabled: row.now_enabled === 1,
      calc_enabled: row.calc_enabled === 1,
      attachments_enabled: row.attachments_enabled === 1,
    };
  }

  save(userId: number, s: ToolSettings, now: number): void {
    this.db
      .prepare(
        `INSERT INTO tool_settings (user_id, web_access, web_use, now_enabled, calc_enabled, attachments_enabled, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET web_access = excluded.web_access, web_use = excluded.web_use, now_enabled = excluded.now_enabled,
           calc_enabled = excluded.calc_enabled, attachments_enabled = excluded.attachments_enabled,
           updated_at = excluded.updated_at`
      )
      .run(userId, s.web_access, s.web_use, s.now_enabled ? 1 : 0, s.calc_enabled ? 1 : 0, s.attachments_enabled ? 1 : 0, now);
  }
}

// Da li se alat sme ponuditi modelu za ovog korisnika. Web se nudi osim kad je "nikad".
const ATTACHMENT_TOOLS = ['search_attachment', 'describe_attachment', 'read_rows', 'read_pages'];
export function toolAllowed(name: string, s: ToolSettings): boolean {
  if (name === 'now') return s.now_enabled;
  if (name === 'calc') return s.calc_enabled;
  if (name === 'web_search') return s.web_access !== 'never';
  if (ATTACHMENT_TOOLS.includes(name)) return s.attachments_enabled;
  return true;
}
