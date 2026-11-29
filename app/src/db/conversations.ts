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
  totalMs?: number;
  loadMs?: number | null;
  promptEvalMs?: number | null;
  evalMs?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  firstTokenMs?: number | null;
  doneReason?: string;
  finishedAt?: number;
}

export interface StoredMessage {
  id: number;
  role: MessageRole;
  content: string;
  createdAt: number;
  meta: MessageMeta | null;
}

export const MAX_SYSTEM_PROMPT = 2000;

// Escapuje LIKE džokere da korisnikov unos "%" ili "_" bude običan tekst.
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function createConversation(db: DbQuery, title: string, model: string): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO conversations (title, model, title_custom) VALUES (?, ?, 0)',
    makeTitle(title),
    model
  );
  return res.lastInsertRowId;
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
    updated_at: number;
  }>(
    'SELECT id, title, model, pinned, title_custom, system_prompt, thinking, tools_enabled, updated_at FROM conversations WHERE id = ?',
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
    updatedAt: r.updated_at,
  };
}

// Lista razgovora, prikvačeni prvo, pa po zadnjoj aktivnosti. Pretraga: naslov ILI sadržaj poruka.
export async function listConversations(db: DbQuery, query = ''): Promise<ListedConversation[]> {
  const q = query.trim();
  const pattern = likePattern(q);
  const rows = await db.getAllAsync<{ id: number; title: string; pinned: number; updated_at: number }>(
    `SELECT c.id, c.title, c.pinned, c.updated_at
       FROM conversations c
      WHERE ? = ''
         OR c.title LIKE ? ESCAPE '\\'
         OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content LIKE ? ESCAPE '\\')
      ORDER BY c.pinned DESC, c.updated_at DESC, c.id DESC`,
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
  meta: MessageMeta | null = null
): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO messages (conversation_id, role, content, meta) VALUES (?, ?, ?, ?)',
    conversationId,
    role,
    content,
    meta ? JSON.stringify(meta) : null
  );
  // Vrijeme u milisekundama (JS), da razgovori u istoj sekundi ostanu sortirani.
  await db.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', Date.now(), conversationId);
  return res.lastInsertRowId;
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
