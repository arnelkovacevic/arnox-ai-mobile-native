// Baza računa, sesija i pokušaja prijave (ugrađeni SQLite, node:sqlite). Lozinke su samo kao hash,
// tokeni sesija samo kao SHA-256 hash.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1))
);
CREATE INDEX idx_login_attempts_email ON login_attempts (email, attempted_at);
CREATE INDEX idx_login_attempts_ip ON login_attempts (ip, attempted_at);
`,
  },
  {
    // Faza 2: razgovori i poruke na serveru (vezani za korisnika). ID-jevi dolaze iz aplikacije (UUID v4).
    version: 2,
    sql: `
CREATE TABLE conversations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT,
  model TEXT,
  system_prompt TEXT,
  enabled_tools_json TEXT,
  web_mode TEXT,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_conversations_user ON conversations (user_id, updated_at);
CREATE TABLE messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  thinking TEXT,
  status TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'stopped', 'error')),
  model TEXT,
  meta_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_conversation ON messages (conversation_id, created_at);
`,
  },
  {
    // Faza 3: tombstone za obrisane razgovore, da telefoni saznaju za brisanje.
    version: 3,
    sql: `
CREATE TABLE deleted_conversations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  deleted_at INTEGER NOT NULL
);
CREATE INDEX idx_deleted_conversations_user ON deleted_conversations (user_id, deleted_at);
`,
  },
  {
    // Ispravka gubitka odgovora: vrijeme posljednje izmjene poruke (updated_at iz operacije uređivanja).
    // Stara operacija ne može da prepiše noviju izmjenu.
    version: 4,
    sql: `
ALTER TABLE messages ADD COLUMN edited_at INTEGER;
`,
  },
  {
    // Veza prilog-poruka. Prilozi žive u DRUGOJ SQLite bazi (attachments.sqlite), pa attachment_id nema pravi FK:
    // vlasništvo se provjerava u aplikaciji, a veza se briše uz poruku (kaskada) i uz prilog (unlinkAttachment).
    version: 5,
    sql: `
CREATE TABLE message_attachments (
  message_id TEXT NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (message_id, attachment_id)
);
CREATE INDEX idx_message_attachments_att ON message_attachments (attachment_id, user_id);
`,
  },
  {
    // Profil na serveru: ime, nadimak i slika (u bazi, da backup bude jedan fajl).
    version: 6,
    sql: `
ALTER TABLE users ADD COLUMN full_name TEXT;
ALTER TABLE users ADD COLUMN nickname TEXT;
ALTER TABLE users ADD COLUMN avatar BLOB;
ALTER TABLE users ADD COLUMN avatar_type TEXT;
`,
  },
  {
    // Onemogućen korisnik: ne prijavljuje se, a njegove sesije se opozivaju (ne briše se).
    version: 7,
    sql: `
ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    // Jezik korisnika (vezan za račun, kao ime i nadimak): bs, it, en ili de.
    version: 8,
    sql: `
ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'bs';
`,
  },
  {
    // Konektor Kalendar (faza 1): samo postavke, nikad događaji ni sadržaj kalendara.
    // Vraćanje (ručno, ako treba): DROP TABLE calendar_selection; DROP TABLE calendar_settings; i PRAGMA user_version = 8.
    version: 9,
    sql: `
CREATE TABLE calendar_settings (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  read_mode TEXT NOT NULL DEFAULT 'always' CHECK (read_mode IN ('never', 'ask', 'always')),
  write_mode TEXT NOT NULL DEFAULT 'ask' CHECK (write_mode IN ('never', 'ask', 'always')),
  write_account TEXT,
  write_calendar TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE calendar_selection (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  account_name TEXT NOT NULL,
  calendar_name TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  PRIMARY KEY (user_id, account_name, calendar_name)
);
`,
  },
  {
    // Konektor Podsjetnici: samo postavke (dozvole i lista za pisanje). Naslovi i lista ostaju na telefonu.
    // Vraćanje (ručno, ako treba): DROP TABLE reminder_settings; i PRAGMA user_version = 9.
    version: 10,
    sql: `
CREATE TABLE reminder_settings (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  read_mode TEXT NOT NULL DEFAULT 'always' CHECK (read_mode IN ('never', 'ask', 'always')),
  write_mode TEXT NOT NULL DEFAULT 'ask' CHECK (write_mode IN ('never', 'ask', 'always')),
  write_list TEXT,
  updated_at INTEGER NOT NULL
);
`,
  },
  {
    // Je li jezik korisnik ručno izabrao (PATCH profila). Bez toga važi jezik telefona, a zadani "bs" ne prebacuje aplikaciju.
    // Vraćanje (ručno, ako treba): ALTER TABLE users DROP COLUMN language_chosen; i PRAGMA user_version = 10.
    version: 11,
    sql: `
ALTER TABLE users ADD COLUMN language_chosen INTEGER NOT NULL DEFAULT 0 CHECK (language_chosen IN (0, 1));
`,
  },
  {
    // Poslovi odgovora modela: koji je odgovor u toku, završen, prekinut ili čeka u redu. Odgovor se generiše na serveru
    // i kad klijent ode. Statusi poruka ostaju kakvi jesu (complete, stopped, error); ovdje je stanje posla.
    // Vraćanje (ručno, ako treba): DROP TABLE jobs; i PRAGMA user_version = 11.
    version: 12,
    sql: `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  conversation_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'complete', 'stopped', 'interrupted', 'timeout', 'error')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs (status);
`,
  },
  {
    // Poveznica posla i poruke odgovora (za nastavak prikaza i izbornik). Statusi posla (timeout, interrupted) žive
    // u tabeli jobs; statusi poruka ostaju kakvi jesu (tabela messages se ne rebuilda, da se ne diraju priloge).
    // Vraćanje (ručno, ako treba): ALTER TABLE jobs DROP COLUMN message_id; i PRAGMA user_version = 12.
    version: 13,
    sql: `
ALTER TABLE jobs ADD COLUMN message_id TEXT;
`,
  },
  {
    // Postavke alata po korisniku (Postavke → Alati): odobrenje za web, način korištenja weba, uključenost alata.
    // Vraćanje (ručno, ako treba): DROP TABLE tool_settings; i PRAGMA user_version = 13.
    version: 14,
    sql: `
CREATE TABLE tool_settings (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  web_approval INTEGER NOT NULL DEFAULT 1 CHECK (web_approval IN (0, 1)),
  web_mode TEXT NOT NULL DEFAULT 'auto' CHECK (web_mode IN ('auto', 'always')),
  now_enabled INTEGER NOT NULL DEFAULT 1 CHECK (now_enabled IN (0, 1)),
  calc_enabled INTEGER NOT NULL DEFAULT 1 CHECK (calc_enabled IN (0, 1)),
  attachments_enabled INTEGER NOT NULL DEFAULT 1 CHECK (attachments_enabled IN (0, 1)),
  updated_at INTEGER NOT NULL
);
`,
  },
  {
    // Pristup web pretrazi: nikad / pitaj / uvijek (zamjenjuje web_approval i web_mode iz verzije 14). Stare kolone
    // ostaju, ali se više ne čitaju. Stare vrijednosti se prenose: odobrenje uključeno -> pitaj, isključeno -> uvijek.
    // Vraćanje (ručno, ako treba): ALTER TABLE tool_settings DROP COLUMN web_access; i PRAGMA user_version = 14.
    version: 15,
    sql: `
ALTER TABLE tool_settings ADD COLUMN web_access TEXT NOT NULL DEFAULT 'ask' CHECK (web_access IN ('never', 'ask', 'always'));
UPDATE tool_settings SET web_access = CASE WHEN web_approval = 1 THEN 'ask' ELSE 'always' END;
`,
  },
  {
    // Način korištenja weba (odvojeno od dopuštenja): auto = model odlučuje kad treba, always = za aktuelne podatke
    // uvijek ide na web. Vraćanje (ručno, ako treba): ALTER TABLE tool_settings DROP COLUMN web_use; i PRAGMA user_version = 15.
    version: 16,
    sql: `
ALTER TABLE tool_settings ADD COLUMN web_use TEXT NOT NULL DEFAULT 'auto' CHECK (web_use IN ('auto', 'always'));
`,
  },
  {
    // Konektor Kontakti: samo postavka dozvole za čitanje. Kontakti se ne čuvaju na serveru.
    // Vraćanje (ručno, ako treba): DROP TABLE contacts_settings; i PRAGMA user_version = 16.
    version: 17,
    sql: `
CREATE TABLE contacts_settings (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  read_mode TEXT NOT NULL DEFAULT 'ask' CHECK (read_mode IN ('never', 'ask', 'always')),
  updated_at INTEGER NOT NULL
);
`,
  },
  {
    // Konektor Pozicija: samo postavka dozvole za čitanje. Koordinate se ne čuvaju na serveru.
    // Vraćanje (ručno, ako treba): DROP TABLE location_settings; i PRAGMA user_version = 17.
    version: 18,
    sql: `
CREATE TABLE location_settings (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  read_mode TEXT NOT NULL DEFAULT 'ask' CHECK (read_mode IN ('never', 'ask', 'always')),
  updated_at INTEGER NOT NULL
);
`,
  },
  {
    // Gmail veza (jedan nalog po korisniku): refresh token je ŠIFROVAN (CREDENTIALS_MASTER_KEY), access token se ne čuva.
    // Jednokratni ticketi (sha256 otisak) za pokretanje povezivanja iz browsera na Mac-u.
    // Vraćanje (ručno, ako treba): DROP TABLE oauth_tickets; DROP TABLE gmail_accounts; i PRAGMA user_version = 18.
    version: 19,
    sql: `
CREATE TABLE gmail_accounts (
  user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email TEXT,
  refresh_token_enc TEXT NOT NULL,
  connected_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE oauth_tickets (
  ticket_hash TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
`,
  },
  {
    // Dozvola po Gmail alatu: blocked (sakriven), ask (pita prije poziva, zadano), always (poziva bez pitanja).
    // Vraćanje (ručno, ako treba): DROP TABLE gmail_tool_permissions; i PRAGMA user_version = 19.
    version: 20,
    sql: `
CREATE TABLE gmail_tool_permissions (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  tool TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('blocked', 'ask', 'always')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, tool)
);
`,
  },
  {
    // Projekti na serveru (vezani za račun): naziv, upute, i veza razgovora sa projektom.
    // Brisanje projekta vraća razgovore bez projekta (ON DELETE SET NULL), razgovori ostaju.
    // Vraćanje (ručno, ako treba): DROP TABLE projects; i PRAGMA user_version = 20 (kolona conversations.project_id se ostavlja).
    version: 21,
    sql: `
CREATE TABLE projects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_projects_user ON projects (user_id);
ALTER TABLE conversations ADD COLUMN project_id TEXT REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX idx_conversations_project ON conversations (project_id);
`,
  },
  {
    // Kalendar: dozvola za brisanje događaja. Zadano "pitaj svaki put".
    // Vraćanje (ručno, ako treba): ALTER TABLE calendar_settings DROP COLUMN delete_mode; i PRAGMA user_version = 21.
    version: 22,
    sql: `
ALTER TABLE calendar_settings ADD COLUMN delete_mode TEXT NOT NULL DEFAULT 'ask' CHECK (delete_mode IN ('never', 'ask', 'always'));
`,
  },
];

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  is_admin: number;
  created_at: number;
  last_login_at: number | null;
  disabled: number;
  full_name: string | null;
  language: string;
}

export interface SessionRow {
  id: number;
  user_id: number;
  token_hash: string;
  last_used_at: number;
  expires_at: number;
  revoked_at: number | null;
}

export class AccountStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    const current = Number((this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    for (const m of MIGRATIONS) {
      if (m.version <= current) continue;
      this.db.exec('BEGIN;');
      try {
        this.db.exec(m.sql);
        this.db.exec(`PRAGMA user_version = ${m.version};`);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  createUser(email: string, passwordHash: string, isAdmin: boolean, now: number = Date.now()): number {
    const res = this.db
      .prepare('INSERT INTO users (email, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?)')
      .run(email, passwordHash, isAdmin ? 1 : 0, now);
    return Number(res.lastInsertRowid);
  }

  findUserByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  }

  // Poslovi odgovora (tabela jobs). Status se mijenja samo iz ovih metoda.
  insertJob(id: string, userId: number, conversationId: string | null, status: 'queued' | 'running', now: number): void {
    this.db
      .prepare('INSERT INTO jobs (id, user_id, conversation_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, conversationId, status, now, now);
  }

  updateJobStatus(id: string, status: 'running' | 'complete' | 'stopped' | 'timeout' | 'error', now: number): void {
    this.db.prepare('UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
  }

  setJobMessage(id: string, messageId: string): void {
    this.db.prepare('UPDATE jobs SET message_id = ? WHERE id = ?').run(messageId, id);
  }

  // Posljednji posao razgovora vlasnika (za prikaz posla u toku i poruka o statusu).
  latestJobForConversation(userId: number, conversationId: string): { id: string; status: string; message_id: string | null; updated_at: number } | null {
    const row = this.db
      .prepare('SELECT id, status, message_id, updated_at FROM jobs WHERE user_id = ? AND conversation_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(userId, conversationId) as { id: string; status: string; message_id: string | null; updated_at: number } | undefined;
    return row ?? null;
  }

  // Pri pokretanju servera: poslovi koji su bili u toku ili u redu više ne rade (nema automatskog nastavka).
  markInterruptedJobs(now: number): number {
    const result = this.db
      .prepare("UPDATE jobs SET status = 'interrupted', updated_at = ? WHERE status IN ('queued', 'running')")
      .run(now);
    return Number(result.changes);
  }

  // Profil korisnika (ime, nadimak, ima li sliku). Slika se ne vraća ovdje (vidi getAvatar).
  profileOf(
    userId: number
  ): { full_name: string | null; nickname: string | null; has_avatar: boolean; language: string; language_chosen: boolean } | undefined {
    const row = this.db
      .prepare('SELECT full_name, nickname, language, language_chosen, avatar IS NOT NULL AS has_avatar FROM users WHERE id = ?')
      .get(userId) as { full_name: string | null; nickname: string | null; language: string; language_chosen: number; has_avatar: number } | undefined;
    return row
      ? {
          full_name: row.full_name,
          nickname: row.nickname,
          has_avatar: Number(row.has_avatar) === 1,
          language: row.language,
          language_chosen: Number(row.language_chosen) === 1,
        }
      : undefined;
  }

  // Jezik korisnika (bs, it, en, de). `chosen` = korisnik je ručno izabrao jezik (PATCH profila); kreiranje ga ne postavlja.
  setLanguage(userId: number, language: string, chosen: boolean = true): void {
    this.db.prepare('UPDATE users SET language = ?, language_chosen = ? WHERE id = ?').run(language, chosen ? 1 : 0, userId);
  }

  // Ažuriranje imena i nadimka. Undefined = ne mijenja se; null ili prazno = briše se.
  updateProfile(userId: number, patch: { fullName?: string | null; nickname?: string | null }): void {
    if (patch.fullName !== undefined) {
      this.db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(patch.fullName, userId);
    }
    if (patch.nickname !== undefined) {
      this.db.prepare('UPDATE users SET nickname = ? WHERE id = ?').run(patch.nickname, userId);
    }
  }

  // Slika profila (BLOB u bazi). null briše sliku.
  setAvatar(userId: number, type: string | null, data: Buffer | null): void {
    this.db.prepare('UPDATE users SET avatar = ?, avatar_type = ? WHERE id = ?').run(data, type, userId);
  }

  getAvatar(userId: number): { type: string; data: Buffer } | null {
    const row = this.db.prepare('SELECT avatar, avatar_type FROM users WHERE id = ?').get(userId) as
      | { avatar: Uint8Array | null; avatar_type: string | null }
      | undefined;
    if (!row || !row.avatar || !row.avatar_type) return null;
    return { type: row.avatar_type, data: Buffer.from(row.avatar) };
  }

  findUserById(id: number): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  listUsers(): Omit<UserRow, 'password_hash'>[] {
    return this.db
      .prepare('SELECT id, email, is_admin, created_at, last_login_at FROM users ORDER BY id ASC')
      .all() as unknown as Omit<UserRow, 'password_hash'>[];
  }

  setLastLogin(userId: number, now: number): void {
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, userId);
  }

  createSession(userId: number, tokenHash: string, now: number, expiresAt: number): void {
    this.db
      .prepare('INSERT INTO sessions (user_id, token_hash, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, tokenHash, now, now, expiresAt);
  }

  findSessionByTokenHash(tokenHash: string): SessionRow | undefined {
    return this.db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash) as SessionRow | undefined;
  }

  // Klizni rok: svaki zahtjev produžava sesiju.
  touchSession(sessionId: number, now: number, expiresAt: number): void {
    this.db.prepare('UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?').run(now, expiresAt, sessionId);
  }

  // Svi korisnikovi aktivni (neopozvani) sesije se opozivaju.
  revokeAllSessions(userId: number, now: number): number {
    const res = this.db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
    return Number(res.changes);
  }

  // Broj aktivnih (neonemogućenih) administratora.
  countActiveAdmins(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_admin = 1 AND disabled = 0').get() as { c: number };
    return Number(row.c);
  }

  setAdmin(userId: number, isAdmin: boolean): void {
    this.db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(isAdmin ? 1 : 0, userId);
  }

  setDisabled(userId: number, disabled: boolean): void {
    this.db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, userId);
  }

  // Lista računa za admin ekran (bez hash-a lozinke).
  listAllUsers(): {
    id: number;
    email: string;
    is_admin: number;
    full_name: string | null;
    disabled: number;
    created_at: number;
    last_login_at: number | null;
    language: string;
  }[] {
    return this.db
      .prepare('SELECT id, email, is_admin, full_name, disabled, created_at, last_login_at, language FROM users ORDER BY id ASC')
      .all() as never;
  }

  // Izvršava funkciju u transakciji (BEGIN IMMEDIATE, da dvije izmjene ne prođu istovremeno).
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const out = fn();
      this.db.exec('COMMIT;');
      return out;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  revokeSession(sessionId: number, now: number): void {
    this.db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now, sessionId);
  }

  recordAttempt(email: string, ip: string, ok: boolean, now: number): void {
    this.db.prepare('INSERT INTO login_attempts (email, ip, attempted_at, ok) VALUES (?, ?, ?, ?)').run(email, ip, now, ok ? 1 : 0);
  }

  // Broj pokušaja (uspješnih i neuspješnih) u prozoru. Uspjeh ne briše pokušaje.
  countAttemptsByEmail(email: string, sinceMs: number): number {
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM login_attempts WHERE email = ? AND attempted_at >= ?').get(email, sinceMs) as { c: number };
    return Number(row.c);
  }

  countAttemptsByIp(ip: string, sinceMs: number): number {
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM login_attempts WHERE ip = ? AND attempted_at >= ?').get(ip, sinceMs) as { c: number };
    return Number(row.c);
  }

  // Zajednička baza (računi, sesije, razgovori). Koristi je HistoryStore; ne zatvara se odvojeno.
  database(): DatabaseSync {
    return this.db;
  }

  close(): void {
    this.db.close();
  }
}
