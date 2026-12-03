// Razgovori i poruke (shema iz M4). Parametrizovani upiti. Tipovi su minimalni da se testira bez expo-sqlite.
import type { MessageRole } from '@/utils/interfaces';
import type { DbQuery } from '@/db/query-type';

export const MAX_TITLE = 80;

// Naslov se skraćuje na prvih 80 znakova (prva korisnička poruka postaje naslov).
export function makeTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1)}…` : clean || 'Novi chat';
}

export interface ConversationRow {
  id: number;
  title: string;
  model: string;
  pinned: boolean;
  titleCustom: boolean;
  systemPrompt: string;
  thinking: boolean;
  toolsEnabled: boolean;
  toolsOff: string[];
  webMode: WebMode;
  updatedAt: number;
}

export interface ListedConversation {
  id: number;
  title: string;
  pinned: boolean;
  updatedAt: number;
}

export interface MessageMeta {
  model?: string;
  // Status odgovora sa servera (complete, stopped, error, timeout).
  status?: string;
  totalMs?: number;
  loadMs?: number | null;
  promptEvalMs?: number | null;
  evalMs?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  firstTokenMs?: number | null;
  doneReason?: string;
  finishedAt?: number;
  // Provjera odgovora kad je pretraga bila uključena (null: nije provjeravano).
  webCheck?: 'cited' | 'uncited' | null;
  // Koliko starijih poruka nije poslato modelu (budžet konteksta). 0 ili izostavljeno: sve je poslato.
  contextTrimmed?: number;
}

export interface StoredMessage {
  id: number;
  role: MessageRole;
  content: string;
  createdAt: number;
  meta: MessageMeta | null;
}

export const MAX_SYSTEM_PROMPT = 2000;

// Ispravan niz imena alata; neispravan zapis se tretira kao prazan (svi uključeni).
export function parseToolsOff(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// Escapuje LIKE džokere da korisnikov unos "%" ili "_" bude običan tekst.
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function createConversation(
  db: DbQuery,
  title: string,
  model: string,
  uuid: string | null = null,
  owner: string | null = null
): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO conversations (title, model, title_custom, uuid, owner_user_id) VALUES (?, ?, 0, ?, ?)',
    makeTitle(title),
    model,
    uuid,
    owner
  );
  return res.lastInsertRowId;
}

// Automatski naslov: upisuje se samo dok korisnik nije ručno preimenovao razgovor (title_custom = 0).
export async function setAutoTitle(db: DbQuery, id: number, title: string): Promise<void> {
  await db.runAsync('UPDATE conversations SET title = ? WHERE id = ? AND title_custom = 0', title.slice(0, MAX_TITLE), id);
}

// Lokalni ID razgovora po UUID-u (ili null).
export async function getConversationIdByUuid(db: DbQuery, uuid: string): Promise<number | null> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM conversations WHERE uuid = ?', uuid);
  return rows[0]?.id ?? null;
}

// Razgovor koji je došao sa servera: dodaje se sa vlasnikom trenutnog korisnika.
export async function insertSyncedConversation(
  db: DbQuery,
  owner: string,
  uuid: string,
  row: { title: string | null; model: string | null; pinned: boolean; createdAt: number; updatedAt: number }
): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO conversations (title, model, pinned, title_custom, created_at, updated_at, uuid, owner_user_id, server_synced_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)',
    row.title ?? '',
    row.model ?? '',
    row.pinned ? 1 : 0,
    row.createdAt,
    row.updatedAt,
    uuid,
    owner,
    row.updatedAt
  );
  return res.lastInsertRowId;
}

// Ažuriranje naslova, modela i prikvačivanja razgovora sa servera (kad nema stavki u redu).
export async function updateSyncedConversation(
  db: DbQuery,
  uuid: string,
  row: { title: string | null; model: string | null; pinned: boolean; updatedAt: number }
): Promise<void> {
  await db.runAsync(
    'UPDATE conversations SET title = ?, model = ?, pinned = ?, updated_at = ?, server_synced_at = ? WHERE uuid = ?',
    row.title ?? '',
    row.model ?? '',
    row.pinned ? 1 : 0,
    row.updatedAt,
    row.updatedAt,
    uuid
  );
}

// Poruka sa servera: dodaje se ako ne postoji (po UUID-u).
// Sadržaj asistentove poruke sa servera (djelimičan dok posao radi, pa konačan). Ne skraćuje lokalni tekst.
export async function updateSyncedMessageContent(db: DbQuery, uuid: string, content: string, meta: MessageMeta | null): Promise<void> {
  await db.runAsync(
    'UPDATE messages SET content = ?, meta = ? WHERE uuid = ? AND length(content) < length(?)',
    content,
    meta ? JSON.stringify(meta) : null,
    uuid,
    content
  );
}

export async function insertSyncedMessage(
  db: DbQuery,
  conversationId: number,
  uuid: string,
  role: MessageRole,
  content: string,
  createdAt: number,
  meta: MessageMeta | null
): Promise<void> {
  await db.runAsync(
    'INSERT OR IGNORE INTO messages (conversation_id, role, content, meta, uuid, created_at, server_synced_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    conversationId,
    role,
    content,
    meta ? JSON.stringify(meta) : null,
    uuid,
    createdAt,
    createdAt
  );
}

// Brisanje lokalnog razgovora po UUID-u (poruke kaskadno).
export async function deleteConversationByUuid(db: DbQuery, uuid: string): Promise<void> {
  await db.runAsync('DELETE FROM conversations WHERE uuid = ?', uuid);
}

// Označava poruke kao poslane na server.
export async function markMessagesSynced(db: DbQuery, uuids: string[], at: number): Promise<void> {
  for (const uuid of uuids) {
    await db.runAsync('UPDATE messages SET server_synced_at = ? WHERE uuid = ?', at, uuid);
  }
}

export interface MessageRowForSync {
  id: number;
  uuid: string;
  role: MessageRole;
  content: string;
  created_at: number;
  meta: string | null;
}

// Poruke razgovora koje još nisu na serveru (za batch upsert), najstarije prvo.
export async function listUnsyncedMessages(
  db: DbQuery,
  conversationId: number,
  limit: number
): Promise<MessageRowForSync[]> {
  return db.getAllAsync(
    'SELECT id, uuid, role, content, created_at, meta FROM messages WHERE conversation_id = ? AND uuid IS NOT NULL AND server_synced_at IS NULL ORDER BY id ASC LIMIT ?',
    conversationId,
    limit
  );
}

// Stanje sinhronizacije po korisniku (zadnji pregled promjena, ms).
export async function getLastSyncAt(db: DbQuery, owner: string): Promise<number> {
  const rows = await db.getAllAsync<{ last_sync_at: number }>('SELECT last_sync_at FROM sync_state WHERE owner_user_id = ?', owner);
  return Number(rows[0]?.last_sync_at ?? 0);
}

export async function setLastSyncAt(db: DbQuery, owner: string, at: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO sync_state (owner_user_id, last_sync_at) VALUES (?, ?) ON CONFLICT(owner_user_id) DO UPDATE SET last_sync_at = excluded.last_sync_at',
    owner,
    at
  );
}

// UUID razgovora (ID na serveru), ili null za razgovore iz prije faze 2.
export async function getConversationUuid(db: DbQuery, id: number): Promise<string | null> {
  const rows = await db.getAllAsync<{ uuid: string | null }>('SELECT uuid FROM conversations WHERE id = ?', id);
  return rows[0]?.uuid ?? null;
}

// UUID zadnje korisničke poruke u razgovoru (za ponovno generisanje odgovora).
export async function getLastUserMessageUuid(db: DbQuery, conversationId: number): Promise<string | null> {
  const rows = await db.getAllAsync<{ uuid: string | null }>(
    "SELECT uuid FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY id DESC LIMIT 1",
    conversationId
  );
  return rows[0]?.uuid ?? null;
}

// UUID poruke (za uređivanje poruke korisnika).
export async function getMessageUuid(db: DbQuery, messageId: number): Promise<string | null> {
  const rows = await db.getAllAsync<{ uuid: string | null }>('SELECT uuid FROM messages WHERE id = ?', messageId);
  return rows[0]?.uuid ?? null;
}

export async function getConversation(db: DbQuery, id: number): Promise<ConversationRow | null> {
  const rows = await db.getAllAsync<{
    id: number;
    title: string;
    model: string;
    pinned: number;
    title_custom: number;
    system_prompt: string;
    thinking: number;
    tools_enabled: number;
    tools_off: string;
    web_mode: string;
    updated_at: number;
  }>(
    'SELECT id, title, model, pinned, title_custom, system_prompt, thinking, tools_enabled, tools_off, web_mode, updated_at FROM conversations WHERE id = ?',
    id
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    model: r.model,
    pinned: r.pinned === 1,
    titleCustom: r.title_custom === 1,
    systemPrompt: r.system_prompt,
    thinking: r.thinking === 1,
    toolsEnabled: r.tools_enabled === 1,
    toolsOff: parseToolsOff(r.tools_off),
    webMode: parseWebMode(r.web_mode),
    updatedAt: r.updated_at,
  };
}

// Lista razgovora, prikvačeni prvo, pa po zadnjoj aktivnosti. Pretraga: naslov ILI sadržaj poruka.
// Razgovori prijavljenog korisnika. Tuđi (ili stari bez vlasnika) se ne prikazuju.
export async function listConversations(db: DbQuery, owner: string, query = ''): Promise<ListedConversation[]> {
  const q = query.trim();
  const pattern = likePattern(q);
  const rows = await db.getAllAsync<{ id: number; title: string; pinned: number; updated_at: number }>(
    `SELECT c.id, c.title, c.pinned, c.updated_at
       FROM conversations c
      WHERE c.owner_user_id = ?
        AND (? = ''
         OR c.title LIKE ? ESCAPE '\\'
         OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content LIKE ? ESCAPE '\\'))
      ORDER BY c.pinned DESC, c.updated_at DESC, c.id DESC`,
    owner,
    q,
    pattern,
    pattern
  );
  return rows.map((r) => ({ id: r.id, title: r.title, pinned: r.pinned === 1, updatedAt: r.updated_at }));
}

export async function getMessages(db: DbQuery, conversationId: number): Promise<StoredMessage[]> {
  const rows = await db.getAllAsync<{ id: number; role: MessageRole; content: string; created_at: number; meta: string | null }>(
    'SELECT id, role, content, created_at, meta FROM messages WHERE conversation_id = ? ORDER BY id ASC',
    conversationId
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    createdAt: r.created_at,
    meta: parseMeta(r.meta),
  }));
}

function parseMeta(raw: string | null): MessageMeta | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MessageMeta;
  } catch {
    return null;
  }
}

export async function addMessage(
  db: DbQuery,
  conversationId: number,
  role: MessageRole,
  content: string,
  meta: MessageMeta | null = null,
  uuid: string | null = null
): Promise<number> {
  // Poruka sa istim UUID-om može već postojati (sinhronizacija je dodala djelimičan odgovor sa servera dok je
  // odgovor još nastajao). Tada se samo osvježava sadržaj, pa ne nastaje duplikat ni greška.
  let id: number;
  if (uuid !== null) {
    await db.runAsync(
      'INSERT INTO messages (conversation_id, role, content, meta, uuid) VALUES (?, ?, ?, ?, ?) ON CONFLICT(uuid) WHERE uuid IS NOT NULL DO UPDATE SET content = excluded.content, meta = excluded.meta',
      conversationId,
      role,
      content,
      meta ? JSON.stringify(meta) : null,
      uuid
    );
    const row = await db.getAllAsync<{ id: number }>('SELECT id FROM messages WHERE uuid = ?', uuid);
    id = Number(row[0]?.id);
  } else {
    const res = await db.runAsync(
      'INSERT INTO messages (conversation_id, role, content, meta, uuid) VALUES (?, ?, ?, ?, ?)',
      conversationId,
      role,
      content,
      meta ? JSON.stringify(meta) : null,
      null
    );
    id = Number(res.lastInsertRowId);
  }
  // Vrijeme u milisekundama (JS), da razgovori u istoj sekundi ostanu sortirani.
  await db.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', Date.now(), conversationId);
  return id;
}

// Ručno preimenovanje: naslov se više ne mijenja automatski.
export async function renameConversation(db: DbQuery, id: number, title: string): Promise<void> {
  const clean = title.trim();
  if (!clean) return;
  await db.runAsync(
    'UPDATE conversations SET title = ?, title_custom = 1 WHERE id = ?',
    clean.slice(0, MAX_TITLE),
    id
  );
}

export async function setPinned(db: DbQuery, id: number, pinned: boolean): Promise<void> {
  await db.runAsync('UPDATE conversations SET pinned = ? WHERE id = ?', pinned ? 1 : 0, id);
}

// Brisanje razgovora; poruke se brišu kaskadno (ON DELETE CASCADE uz PRAGMA foreign_keys = ON).
export async function deleteConversation(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('DELETE FROM conversations WHERE id = ?', id);
}

// Model po razgovoru (bira se iz liste sa servera).
export async function setConversationModel(db: DbQuery, id: number, model: string): Promise<void> {
  const clean = model.trim();
  if (!clean) return;
  await db.runAsync('UPDATE conversations SET model = ? WHERE id = ?', clean, id);
}

// Sistemski prompt po razgovoru. Prazan tekst briše prompt.
export async function setSystemPrompt(db: DbQuery, id: number, prompt: string): Promise<void> {
  const clean = prompt.trim().slice(0, MAX_SYSTEM_PROMPT);
  await db.runAsync('UPDATE conversations SET system_prompt = ? WHERE id = ?', clean, id);
}

// Ispravka korisničke poruke (uređivanje).
export async function updateMessageContent(db: DbQuery, messageId: number, content: string): Promise<void> {
  await db.runAsync('UPDATE messages SET content = ? WHERE id = ?', content, messageId);
}

// Briše poruke razgovora čiji je id veći od zadanog (sve poslije tačke izmjene).
export async function deleteMessagesAfter(db: DbQuery, conversationId: number, messageId: number): Promise<void> {
  await db.runAsync(
    'DELETE FROM messages WHERE conversation_id = ? AND id > ?',
    conversationId,
    messageId
  );
  await db.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', Date.now(), conversationId);
}

// Brisanje jedne poruke.
export async function deleteMessage(db: DbQuery, messageId: number): Promise<void> {
  await db.runAsync('DELETE FROM messages WHERE id = ?', messageId);
}

// "Riavvolgi": briše poruku i sve poslije nje (vraća se na stanje prije nje).
export async function rewindFrom(db: DbQuery, conversationId: number, messageId: number): Promise<void> {
  await db.runAsync('DELETE FROM messages WHERE conversation_id = ? AND id >= ?', conversationId, messageId);
  await db.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', Date.now(), conversationId);
}

// Razmišljanje modela uključeno ili isključeno za ovaj razgovor.
export async function setConversationThinking(db: DbQuery, id: number, on: boolean): Promise<void> {
  await db.runAsync('UPDATE conversations SET thinking = ? WHERE id = ?', on ? 1 : 0, id);
}

// Alati uključeni za ovaj razgovor.
export async function setToolsEnabled(db: DbQuery, id: number, on: boolean): Promise<void> {
  await db.runAsync('UPDATE conversations SET tools_enabled = ? WHERE id = ?', on ? 1 : 0, id);
}

export interface ToolEventRow {
  callId: string;
  name: string;
  args: string;
  resultSummary: string | null;
  error: string | null;
  durationMs: number | null;
  status: 'ok' | 'error';
}

// Upis poziva alata za jednu poruku modela.
export async function addToolEvents(db: DbQuery, messageId: number, events: ToolEventRow[]): Promise<void> {
  for (const ev of events) {
    await db.runAsync(
      'INSERT INTO tool_events (message_id, call_id, name, args_json, result_summary, error, duration_ms, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      messageId,
      ev.callId,
      ev.name,
      ev.args,
      ev.resultSummary,
      ev.error,
      ev.durationMs,
      ev.status
    );
  }
}

// Pozivi alata za sve poruke razgovora, grupisani po ID-u poruke.
export async function listToolEventsByConversation(
  db: DbQuery,
  conversationId: number
): Promise<Map<number, ToolEventRow[]>> {
  const rows = await db.getAllAsync<{
    message_id: number;
    call_id: string;
    name: string;
    args_json: string;
    result_summary: string | null;
    error: string | null;
    duration_ms: number | null;
    status: 'ok' | 'error';
  }>(
    `SELECT t.message_id, t.call_id, t.name, t.args_json, t.result_summary, t.error, t.duration_ms, t.status
       FROM tool_events t JOIN messages m ON m.id = t.message_id
      WHERE m.conversation_id = ?
      ORDER BY t.id ASC`,
    conversationId
  );
  const out = new Map<number, ToolEventRow[]>();
  for (const r of rows) {
    const list = out.get(r.message_id) ?? [];
    list.push({
      callId: r.call_id,
      name: r.name,
      args: r.args_json,
      resultSummary: r.result_summary,
      error: r.error,
      durationMs: r.duration_ms,
      status: r.status,
    });
    out.set(r.message_id, list);
  }
  return out;
}

// Lista isključenih alata za razgovor (prazna = svi uključeni).
// Pretraga na webu po razgovoru. "off" je zadano; "auto" = model odlučuje; "always" = uputa da pretraži.
export type WebMode = 'off' | 'auto' | 'always';

export function parseWebMode(raw: string | null | undefined): WebMode {
  return raw === 'auto' || raw === 'always' ? raw : 'off';
}

export async function setConversationWebMode(db: DbQuery, id: number, mode: WebMode): Promise<void> {
  await db.runAsync('UPDATE conversations SET web_mode = ? WHERE id = ?', parseWebMode(mode), id);
}

// Izvor odgovora (pretraga ili pročitana stranica). n je redni broj u odgovoru.
export interface SourceRow {
  n: number;
  title: string;
  url: string;
  domain: string;
}

export async function addSources(db: DbQuery, messageId: number, items: SourceRow[]): Promise<void> {
  for (const it of items) {
    await db.runAsync(
      'INSERT INTO sources (message_id, n, title, url, domain) VALUES (?, ?, ?, ?, ?)',
      messageId,
      it.n,
      it.title,
      it.url,
      it.domain
    );
  }
}

// Izvori za sve poruke razgovora, grupisani po ID-u poruke.
export async function listSourcesByConversation(db: DbQuery, conversationId: number): Promise<Map<number, SourceRow[]>> {
  const rows = await db.getAllAsync<{ message_id: number; n: number; title: string; url: string; domain: string }>(
    `SELECT s.message_id, s.n, s.title, s.url, s.domain
       FROM sources s JOIN messages m ON m.id = s.message_id
      WHERE m.conversation_id = ?
      ORDER BY s.id ASC`,
    conversationId
  );
  const out = new Map<number, SourceRow[]>();
  for (const r of rows) {
    const list = out.get(r.message_id) ?? [];
    list.push({ n: r.n, title: r.title, url: r.url, domain: r.domain });
    out.set(r.message_id, list);
  }
  return out;
}

export async function setToolsOff(db: DbQuery, id: number, names: string[]): Promise<void> {
  const clean = [...new Set(names.filter((n) => typeof n === 'string' && /^[a-z_]{1,40}$/.test(n)))];
  await db.runAsync('UPDATE conversations SET tools_off = ? WHERE id = ?', JSON.stringify(clean), id);
}

// Prilog razgovora (lokalni zapis; tekst i dijelovi su na serveru).
export interface AttachmentRow {
  id: number;
  serverId: number;
  conversationId: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'image';
  name: string;
  size: number;
  units: number;
  chunks: number;
  // Poruka uz koju je prilog poslan (null dok čeka slanje).
  messageId: number | null;
}

export interface NewAttachment {
  serverId: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'image';
  name: string;
  size: number;
  units: number;
  chunks: number;
}

export async function addAttachment(db: DbQuery, conversationId: number, a: NewAttachment): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO attachments (server_id, conversation_id, kind, name, size, units, chunks) VALUES (?, ?, ?, ?, ?, ?, ?)',
    a.serverId,
    conversationId,
    a.kind,
    a.name,
    a.size,
    a.units,
    a.chunks
  );
  return Number(res.lastInsertRowId);
}

type AttachmentDbRow = {
  id: number;
  server_id: number;
  conversation_id: number;
  kind: 'pdf' | 'csv' | 'xlsx';
  name: string;
  size: number;
  units: number;
  chunks: number;
  message_id: number | null;
};

const ATTACHMENT_SELECT = `SELECT a.id, a.server_id, a.conversation_id, a.kind, a.name, a.size, a.units, a.chunks, ma.message_id
  FROM attachments a LEFT JOIN message_attachments ma ON ma.attachment_id = a.id`;

function toAttachmentRow(r: AttachmentDbRow): AttachmentRow {
  return {
    id: r.id,
    serverId: r.server_id,
    conversationId: r.conversation_id,
    kind: r.kind,
    name: r.name,
    size: r.size,
    units: r.units,
    chunks: r.chunks,
    messageId: r.message_id,
  };
}

// Prilozi koji čekaju slanje (u traci iznad unosa): još nisu vezani ni za jednu poruku.
export async function listAttachments(db: DbQuery, conversationId: number): Promise<AttachmentRow[]> {
  const rows = await db.getAllAsync<AttachmentDbRow>(
    `${ATTACHMENT_SELECT} WHERE a.conversation_id = ? AND ma.message_id IS NULL ORDER BY a.id ASC`,
    conversationId
  );
  return rows.map(toAttachmentRow);
}

// Svi prilozi razgovora, sa porukom uz koju su poslani (ako jesu).
export async function listAttachmentsByConversation(db: DbQuery, conversationId: number): Promise<AttachmentRow[]> {
  const rows = await db.getAllAsync<AttachmentDbRow>(`${ATTACHMENT_SELECT} WHERE a.conversation_id = ? ORDER BY a.id ASC`, conversationId);
  return rows.map(toAttachmentRow);
}

// Prilozi čekanja postaju prilozi poruke (lokalna veza), redoslijed kao u traci.
export async function linkPendingAttachments(db: DbQuery, conversationId: number, messageId: number): Promise<void> {
  const pending = await listAttachments(db, conversationId);
  for (const [position, a] of pending.entries()) {
    await db.runAsync(
      'INSERT OR IGNORE INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (?, ?, ?, ?)',
      messageId,
      a.id,
      a.serverId,
      position
    );
  }
}

// Server id-jevi priloga uz poruku, po redoslijedu (za slanje na server).
export async function listMessageServerAttachmentIds(db: DbQuery, messageId: number): Promise<number[]> {
  const rows = await db.getAllAsync<{ server_attachment_id: number }>(
    'SELECT server_attachment_id FROM message_attachments WHERE message_id = ? ORDER BY position ASC',
    messageId
  );
  return rows.map((r) => Number(r.server_attachment_id));
}

// Lokalna poruka po UUID-u (za vezu sa prilozima sa servera).
export async function getMessageIdByUuid(db: DbQuery, uuid: string): Promise<number | null> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM messages WHERE uuid = ?', uuid);
  return rows.length > 0 ? Number(rows[0].id) : null;
}

// Prilozi sa servera uz poruku (drugi telefon ili posle reinstalacije). Samo ime, veličina i vrsta:
// tekst priloga se ne preuzima. Postojeći lokalni zapis se ne prepisuje praznim podacima.
export async function applyRemoteAttachments(
  db: DbQuery,
  conversationId: number,
  messageId: number,
  items: { id: number; name: string; kind: 'pdf' | 'csv' | 'xlsx'; size: number }[]
): Promise<void> {
  for (const [position, it] of items.entries()) {
    const existing = await db.getAllAsync<{ id: number }>('SELECT id FROM attachments WHERE server_id = ? AND conversation_id = ?', it.id, conversationId);
    let localId: number;
    if (existing.length > 0) {
      localId = Number(existing[0].id);
    } else {
      const res = await db.runAsync(
        'INSERT INTO attachments (server_id, conversation_id, kind, name, size, units, chunks) VALUES (?, ?, ?, ?, ?, 0, 0)',
        it.id,
        conversationId,
        it.kind,
        it.name,
        it.size
      );
      localId = Number(res.lastInsertRowId);
    }
    await db.runAsync(
      'INSERT OR IGNORE INTO message_attachments (message_id, attachment_id, server_attachment_id, position) VALUES (?, ?, ?, ?)',
      messageId,
      localId,
      it.id,
      position
    );
  }
}

export async function deleteAttachmentRow(db: DbQuery, id: number): Promise<void> {
  await db.runAsync('DELETE FROM attachments WHERE id = ?', id);
}

