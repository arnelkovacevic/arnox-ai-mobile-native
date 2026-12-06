// Verzionirane migracije baze. Stanje verzije čuva se u PRAGMA user_version.
// Čist TypeScript: ne uvozi expo-sqlite, pa se testira u Jestu na pravom SQLite-u.

// Minimalni oblik baze koji migracije trebaju (kompatibilan s expo-sqlite SQLiteDatabase).
export interface DbExec {
  execAsync(sql: string): Promise<unknown>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
}

interface Migration {
  // Za migracije koje prave tabelu ponovo: strani ključevi se isključuju van transakcije.
  fkOff?: boolean;
  version: number;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE chats (
  id INTEGER PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)),
  updated_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY NOT NULL,
  chat_id INTEGER NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'bot')),
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

CREATE INDEX idx_messages_chat ON messages (chat_id, id);
CREATE INDEX idx_chats_updated ON chats (updated_at);
`,
  },
  {
    // Postavke aplikacije (adresa servera, naziv modela). Bez tajni.
    version: 2,
    sql: `
CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`,
  },
  {
    // M4: razgovori. Stara tabela `chats` se kopira u `conversations`, a poruke se prebacuju
    // na conversation_id. Podaci iz verzije 1 i 2 ostaju čitljivi (testirano).
    version: 3,
    sql: `
CREATE TABLE conversations (
  id INTEGER PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  title_custom INTEGER NOT NULL DEFAULT 0 CHECK (title_custom IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)),
  updated_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

INSERT INTO conversations (id, title, model, pinned, title_custom, created_at, updated_at)
  SELECT id, title, '', 0, 0, created_at, updated_at FROM chats;

CREATE TABLE messages_v3 (
  id INTEGER PRIMARY KEY NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'bot')),
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

INSERT INTO messages_v3 (id, conversation_id, role, content, created_at)
  SELECT id, chat_id, role, content, created_at FROM messages;

DROP TABLE messages;
ALTER TABLE messages_v3 RENAME TO messages;
DROP TABLE chats;

CREATE INDEX idx_messages_conversation ON messages (conversation_id, id);
CREATE INDEX idx_conversations_list ON conversations (pinned, updated_at);
`,
  },
  {
    // M5: sistemski prompt po razgovoru. Postojeći podaci ostaju; nova kolona ima prazan podrazumijevani string.
    version: 4,
    sql: `
ALTER TABLE conversations ADD COLUMN system_prompt TEXT NOT NULL DEFAULT '';
`,
  },
  {
    // M6 priprema: metrike odgovora (vrijeme, brzina, tokeni) čuvaju se uz poruku, kao JSON.
    version: 5,
    sql: `
ALTER TABLE messages ADD COLUMN meta TEXT;
`,
  },
  {
    // Razmišljanje modela po razgovoru (uključeno/isključeno). Podrazumijevano isključeno.
    version: 6,
    sql: `
ALTER TABLE conversations ADD COLUMN thinking INTEGER NOT NULL DEFAULT 0 CHECK (thinking IN (0, 1));
`,
  },
  {
    // M7 alati: tabela poziva alata po poruci, i uključenost alata po razgovoru.
    version: 7,
    sql: `
CREATE TABLE tool_events (
  id INTEGER PRIMARY KEY NOT NULL,
  message_id INTEGER NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  call_id TEXT NOT NULL,
  name TEXT NOT NULL,
  args_json TEXT NOT NULL DEFAULT '{}',
  result_summary TEXT,
  error TEXT,
  duration_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error')),
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

CREATE INDEX idx_tool_events_message ON tool_events (message_id);

ALTER TABLE conversations ADD COLUMN tools_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tools_enabled IN (0, 1));
`,
  },
  {
    // Isključeni alati po razgovoru (JSON niz imena). Prazno = svi uključeni.
    version: 8,
    sql: `
ALTER TABLE conversations ADD COLUMN tools_off TEXT NOT NULL DEFAULT '[]';
`,
  },
  {
    // M8 pretraga na webu: način po razgovoru (isključeno, auto, uvijek) i izvori po poruci.
    version: 9,
    sql: `
ALTER TABLE conversations ADD COLUMN web_mode TEXT NOT NULL DEFAULT 'off' CHECK (web_mode IN ('off', 'auto', 'always'));

CREATE TABLE sources (
  id INTEGER PRIMARY KEY NOT NULL,
  message_id INTEGER NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  domain TEXT NOT NULL
);

CREATE INDEX idx_sources_message ON sources (message_id);
`,
  },
  {
    // M6 prilozi: lokalni podaci o prilozima razgovora (tekst je na serveru, ne ovdje).
    version: 10,
    sql: `
CREATE TABLE attachments (
  id INTEGER PRIMARY KEY NOT NULL,
  server_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);

CREATE INDEX idx_attachments_conversation ON attachments (conversation_id);
`,
  },
  {
    // Faza 2: UUID po razgovoru i poruci (isti ID na serveru), i red za čekanje neuspjelih sinhronizacija.
    version: 11,
    sql: `
ALTER TABLE conversations ADD COLUMN uuid TEXT;
ALTER TABLE messages ADD COLUMN uuid TEXT;
CREATE UNIQUE INDEX idx_conversations_uuid ON conversations (uuid) WHERE uuid IS NOT NULL;
CREATE UNIQUE INDEX idx_messages_uuid ON messages (uuid) WHERE uuid IS NOT NULL;
CREATE TABLE sync_pending (
  id INTEGER PRIMARY KEY NOT NULL,
  conversation_uuid TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('update', 'delete')),
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);
`,
  },
  {
    // Faza 3: vlasnik lokalnih razgovora (korisnik sa servera), stanje sinhronizacije po korisniku,
    // i red za čekanje sa operacijama, pokušajima i payload-om.
    version: 12,
    sql: `
ALTER TABLE conversations ADD COLUMN owner_user_id TEXT;
ALTER TABLE conversations ADD COLUMN server_synced_at INTEGER;
ALTER TABLE messages ADD COLUMN server_synced_at INTEGER;
CREATE INDEX idx_conversations_owner ON conversations (owner_user_id);
CREATE TABLE sync_state (
  owner_user_id TEXT PRIMARY KEY NOT NULL,
  last_sync_at INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE sync_pending RENAME TO sync_pending_v11;
CREATE TABLE sync_pending (
  id INTEGER PRIMARY KEY NOT NULL,
  conversation_uuid TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('put_conversation', 'delete_conversation', 'upsert_messages', 'edit_message')),
  payload_json TEXT NOT NULL DEFAULT '{}',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);
INSERT INTO sync_pending (conversation_uuid, op, payload_json, created_at)
  SELECT conversation_uuid,
    CASE op WHEN 'update' THEN 'put_conversation' ELSE 'delete_conversation' END,
    '{}', created_at
  FROM sync_pending_v11;
DROP TABLE sync_pending_v11;
`,
  },
  {
    // XLSX prilozi: tabela attachments dobija vrstu 'xlsx' (rebuild; na nju se ne referiše druga tabela).
    version: 13,
    sql: `
CREATE TABLE attachments_v13 (
  id INTEGER PRIMARY KEY NOT NULL,
  server_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv', 'xlsx')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);
INSERT INTO attachments_v13 (id, server_id, conversation_id, kind, name, size, units, chunks, created_at)
  SELECT id, server_id, conversation_id, kind, name, size, units, chunks, created_at FROM attachments;
DROP TABLE attachments;
ALTER TABLE attachments_v13 RENAME TO attachments;
CREATE INDEX idx_attachments_conversation ON attachments (conversation_id);
`,
  },
  {
    // Prilog poslan uz poruku: message_id je prazan dok je prilog u traci iznad unosa (čeka slanje).
    version: 14,
    sql: `
ALTER TABLE attachments ADD COLUMN message_id INTEGER REFERENCES messages (id) ON DELETE CASCADE;
CREATE INDEX idx_attachments_message ON attachments (message_id);
`,
  },
  {
    // Veza prilog-poruka lokalno (kao na serveru). Prilozi bez veze čekaju slanje.
    version: 15,
    sql: `
CREATE TABLE message_attachments (
  message_id INTEGER NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  attachment_id INTEGER NOT NULL REFERENCES attachments (id) ON DELETE CASCADE,
  server_attachment_id INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (message_id, attachment_id)
);
INSERT INTO message_attachments (message_id, attachment_id, server_attachment_id, position)
  SELECT message_id, id, server_id, 0 FROM attachments WHERE message_id IS NOT NULL;
DROP INDEX idx_attachments_message;
ALTER TABLE attachments DROP COLUMN message_id;
CREATE INDEX idx_message_attachments_att ON message_attachments (attachment_id);
`,
  },
  {
    // Slike kao prilozi: 'image' u CHECK-u. Tabela se pravi ponovo, pa se rade sa ISKLJUČENIM stranim ključevima
    // (inače bi brisanje stare tabele kaskadno obrisalo veze poruka i priloga). Vraćanje: ručno, ako treba.
    version: 16,
    fkOff: true,
    sql: `
CREATE TABLE attachments_v16 (
  id INTEGER PRIMARY KEY NOT NULL,
  server_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'csv', 'xlsx', 'image')),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  units INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);
INSERT INTO attachments_v16 (id, server_id, conversation_id, kind, name, size, units, chunks, created_at)
  SELECT id, server_id, conversation_id, kind, name, size, units, chunks, created_at FROM attachments;
DROP TABLE attachments;
ALTER TABLE attachments_v16 RENAME TO attachments;
CREATE INDEX idx_attachments_conversation ON attachments (conversation_id);
`,
  },
  {
    // Projekti (lokalno, bez servera): naziv i upute. Razgovor može biti u jednom projektu (project_id).
    // Brisanje projekta vraća razgovore bez projekta (ON DELETE SET NULL), poruke ostaju.
    version: 17,
    sql: `
CREATE TABLE projects (
  id INTEGER PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  owner_user_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)),
  updated_at INTEGER NOT NULL DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
);
CREATE INDEX idx_projects_owner ON projects (owner_user_id);
ALTER TABLE conversations ADD COLUMN project_id INTEGER REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX idx_conversations_project ON conversations (project_id);
`,
  },
  {
    // Omiljeni prilozi (Libreria, kartica Preferiti). Vezuje se za prilog na serveru (server_id).
    version: 18,
    sql: `
ALTER TABLE attachments ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    // Sinhronizacija projekata sa serverom: UUID na serveru, oznaka za slanje (dirty) i brisanje (deleted).
    // Veza razgovora sa projektom: UUID projekta na serveru i oznaka da treba poslati promjenu.
    version: 19,
    sql: `
ALTER TABLE projects ADD COLUMN remote_id TEXT;
ALTER TABLE projects ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX idx_projects_remote ON projects (remote_id);
ALTER TABLE conversations ADD COLUMN project_uuid TEXT;
ALTER TABLE conversations ADD COLUMN project_dirty INTEGER NOT NULL DEFAULT 0;
UPDATE conversations SET project_dirty = 1 WHERE project_id IS NOT NULL;
`,
  },
];

export const LATEST_DB_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

// Primjenjuje sve migracije koje nedostaju. Svaka migracija je u svojoj transakciji.
// PRAGMA foreign_keys se postavlja na svakoj konekciji (van transakcije), jer je
// bez toga ON DELETE CASCADE neaktivan.
export async function migrateDb(db: DbExec, upTo: number = Number.MAX_SAFE_INTEGER): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version <= current || migration.version > upTo) continue;
    if (migration.fkOff) await db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
      await db.execAsync('BEGIN;');
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      await db.execAsync('COMMIT;');
    } catch (err) {
      await db.execAsync('ROLLBACK;');
      throw err;
    } finally {
      if (migration.fkOff) await db.execAsync('PRAGMA foreign_keys = ON;');
    }
  }
}
