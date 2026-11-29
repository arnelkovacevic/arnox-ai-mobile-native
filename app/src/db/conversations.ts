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
  updatedAt: number;
}

export interface ListedConversation {
  id: number;
  title: string;
  pinned: boolean;
  updatedAt: number;
}

export interface StoredMessage {
  id: number;
  role: MessageRole;
  content: string;
  createdAt: number;
}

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
    updated_at: number;
  }>('SELECT id, title, model, pinned, title_custom, updated_at FROM conversations WHERE id = ?', id);
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    model: r.model,
    pinned: r.pinned === 1,
    titleCustom: r.title_custom === 1,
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
  const rows = await db.getAllAsync<{ id: number; role: MessageRole; content: string; created_at: number }>(
    'SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC',
    conversationId
  );
  return rows.map((r) => ({ id: r.id, role: r.role, content: r.content, createdAt: r.created_at }));
}

export async function addMessage(
  db: DbQuery,
  conversationId: number,
  role: MessageRole,
  content: string
): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)',
    conversationId,
    role,
    content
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
