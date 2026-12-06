// Razgovori i poruke na serveru. Svaki upit je vezan za user_id iz sesije (nikad iz tijela zahtjeva).
// Razgovor tuđeg korisnika se tretira kao da ne postoji (vraća se "nije pronađeno").
// Sadržaj poruka se NIKAD ne logira.
import type { DatabaseSync } from 'node:sqlite';

export const MAX_TITLE_CHARS = 200;
export const MAX_MODEL_CHARS = 100;
export const MAX_SYSTEM_PROMPT_CHARS = 2000;
export const MAX_LIST_LIMIT = 100;
export const MAX_MESSAGES_LIMIT = 200;

export interface ConversationPatch {
  title?: string | null;
  model?: string | null;
  systemPrompt?: string | null;
  enabledTools?: string[];
  webMode?: 'off' | 'auto' | 'always' | null;
  pinned?: boolean;
  // Projekat razgovora (id projekta ili null). Vlasništvo projekta se provjerava u ruti.
  projectId?: string | null;
}

export interface ConversationRow {
  id: string;
  title: string | null;
  model: string | null;
  pinned: number;
  project_id: string | null;
  updated_at: number;
}

export interface AssistantMessage {
  content: string;
  thinking: string | null;
  status: 'complete' | 'stopped' | 'error';
  model: string | null;
  meta: Record<string, unknown>;
}

export class HistoryStore {
  constructor(private readonly db: DatabaseSync) {}

  // Vlasnik razgovora, ili null ako ne postoji.
  ownerOf(conversationId: string): number | null {
    const row = this.db.prepare('SELECT user_id FROM conversations WHERE id = ?').get(conversationId) as { user_id: number } | undefined;
    return row ? Number(row.user_id) : null;
  }

  // Kreira razgovor ako ne postoji (za korisnika), ili vraća false ako pripada drugom korisniku.
  ensureConversation(userId: number, conversationId: string, now: number): boolean {
    const owner = this.ownerOf(conversationId);
    if (owner === null) {
      this.db
        .prepare('INSERT INTO conversations (id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(conversationId, userId, now, now);
      return true;
    }
    return owner === userId;
  }

  // Upsert polja razgovora (idempotentno). Vraća false ako razgovor ne postoji ili je tuđ.
  // Polja koja nisu poslana ostaju kakva jesu.
  updateConversation(userId: number, conversationId: string, patch: ConversationPatch, now: number): boolean {
    if (!this.ensureConversation(userId, conversationId, now)) return false;
    const sets: string[] = [];
    const values: (string | number | null)[] = [];
    if (patch.title !== undefined) {
      sets.push('title = ?');
      values.push(patch.title === null ? null : patch.title.slice(0, MAX_TITLE_CHARS));
    }
    if (patch.model !== undefined) {
      sets.push('model = ?');
      values.push(patch.model === null ? null : patch.model.slice(0, MAX_MODEL_CHARS));
    }
    if (patch.systemPrompt !== undefined) {
      sets.push('system_prompt = ?');
      values.push(patch.systemPrompt === null ? null : patch.systemPrompt.slice(0, MAX_SYSTEM_PROMPT_CHARS));
    }
    if (patch.enabledTools !== undefined) {
      sets.push('enabled_tools_json = ?');
      values.push(JSON.stringify([...new Set(patch.enabledTools)]));
    }
    if (patch.webMode !== undefined) {
      sets.push('web_mode = ?');
      values.push(patch.webMode);
    }
    if (patch.pinned !== undefined) {
      sets.push('pinned = ?');
      values.push(patch.pinned ? 1 : 0);
    }
    if (patch.projectId !== undefined) {
      sets.push('project_id = ?');
      values.push(patch.projectId);
    }
    sets.push('updated_at = ?');
    values.push(now);
    this.db.prepare(`UPDATE conversations SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...values, conversationId, userId);
    return true;
  }

  // Lista vlastitih razgovora, najnoviji prvi. "before" je updated_at kursor.
  listConversations(userId: number, limit: number, before?: number): ConversationRow[] {
    const safe = Math.min(Math.max(1, limit), MAX_LIST_LIMIT);
    const rows = before === undefined
      ? this.db.prepare('SELECT id, title, model, pinned, project_id, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?').all(userId, safe)
      : this.db.prepare('SELECT id, title, model, pinned, project_id, updated_at FROM conversations WHERE user_id = ? AND updated_at < ? ORDER BY updated_at DESC LIMIT ?').all(userId, before, safe);
    return rows as unknown as ConversationRow[];
  }

  // Veza priloga sa porukom: zamjenjuje prethodne veze te poruke (idempotentno). Vlasništvo je već provjereno.
  linkAttachments(userId: number, messageId: string, attachmentIds: number[]): void {
    this.db.exec('BEGIN;');
    try {
      this.db.prepare('DELETE FROM message_attachments WHERE message_id = ? AND user_id = ?').run(messageId, userId);
      const ins = this.db.prepare('INSERT INTO message_attachments (message_id, attachment_id, user_id, position) VALUES (?, ?, ?, ?)');
      attachmentIds.forEach((id, position) => ins.run(messageId, String(id), userId, position));
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Prilozi po porukama razgovora (redoslijed po poziciji). Samo vlastiti razgovor.
  attachmentLinks(userId: number, conversationId: string): Map<string, number[]> {
    const out = new Map<string, number[]>();
    if (this.ownerOf(conversationId) !== userId) return out;
    const rows = this.db
      .prepare(
        `SELECT ma.message_id AS messageId, ma.attachment_id AS attachmentId
           FROM message_attachments ma JOIN messages m ON m.id = ma.message_id
          WHERE m.conversation_id = ? AND ma.user_id = ?
          ORDER BY ma.position ASC`
      )
      .all(conversationId, userId) as { messageId: string; attachmentId: string }[];
    for (const r of rows) out.set(r.messageId, [...(out.get(r.messageId) ?? []), Number(r.attachmentId)]);
    return out;
  }

  // Briše sve veze tog priloga (sam prilog briše se u bazi priloga).
  unlinkAttachment(userId: number, attachmentId: number): void {
    this.db.prepare('DELETE FROM message_attachments WHERE attachment_id = ? AND user_id = ?').run(String(attachmentId), userId);
  }

  // Poruke vlastitog razgovora po vremenu (najstarije prvo, zadnjih "limit"). Null ako nije vlastiti.
  listMessages(userId: number, conversationId: string, limit: number): unknown[] | null {
    if (this.ownerOf(conversationId) !== userId) return null;
    const safe = Math.min(Math.max(1, limit), MAX_MESSAGES_LIMIT);
    const rows = this.db
      .prepare(
        `SELECT m.id, m.role, m.content, m.thinking, m.status, m.model, m.meta_json, m.created_at,
           (SELECT j.status FROM jobs j WHERE j.message_id = m.id LIMIT 1) AS job_status
         FROM (
           SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?
         ) m ORDER BY m.created_at ASC`
      )
      .all(conversationId, userId, safe) as { status: string; job_status: string | null; meta_json: string | null }[];
    // Status poruke prati posao: istek vremena je "timeout", prekid pri restartu je "error" (vidi jobs).
    return rows.map((r) => {
      const status = r.job_status === 'timeout' ? 'timeout' : r.job_status === 'interrupted' ? 'error' : r.status;
      return { ...r, status, job_status: undefined, meta: r.meta_json ? JSON.parse(r.meta_json) : null, meta_json: undefined };
    });
  }

  // Brisanje vlastitog razgovora (poruke idu kaskadno). Upisuje se tombstone, da telefoni saznaju.
  // False ako nije vlastiti ili ne postoji.
  deleteConversation(userId: number, conversationId: string, now: number = Date.now()): boolean {
    const res = this.db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(conversationId, userId);
    if (Number(res.changes) === 0) return false;
    this.db
      .prepare('INSERT OR REPLACE INTO deleted_conversations (id, user_id, deleted_at) VALUES (?, ?, ?)')
      .run(conversationId, userId, now);
    return true;
  }

  // Batch upsert poruka (idempotentno po ID-u). "not_found" = razgovor ne postoji (409),
  // "foreign" = tuđi razgovor (404). Sve poruke idu u jednoj transakciji.
  upsertMessages(
    userId: number,
    conversationId: string,
    items: { id: string; role: string; content: string; status: string; model: string | null; meta: unknown; created_at: number }[],
    now: number
  ): 'ok' | 'not_found' | 'foreign' {
    const owner = this.ownerOf(conversationId);
    if (owner === null) return 'not_found';
    if (owner !== userId) return 'foreign';
    this.db.exec('BEGIN;');
    try {
      const stmt = this.db.prepare(
        `INSERT INTO messages (id, conversation_id, user_id, role, content, status, model, meta_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET content = excluded.content, status = excluded.status, model = excluded.model,
           meta_json = excluded.meta_json, created_at = excluded.created_at
         WHERE messages.user_id = excluded.user_id AND messages.conversation_id = excluded.conversation_id`
      );
      for (const it of items) {
        stmt.run(it.id, conversationId, userId, it.role, it.content, it.status, it.model, it.meta === null ? null : JSON.stringify(it.meta), it.created_at);
      }
      this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, userId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return 'ok';
  }

  // Izmjena sadržaja poruke, idempotentna po vremenu operacije (updatedAt).
  // - Ako je poruka već izmijenjena novijom operacijom (edited_at >= updatedAt), stara se ignoriše: stale.
  // - Ako je truncateAfter, brišu se poruke nastale POSLIJE poruke, a PRIJE operacije (created_at < updatedAt).
  //   Odgovor nastao poslije operacije (novo ponovno generisanje) ostaje netaknut.
  // Vraća {deleted, stale}, ili null ako poruka ne postoji ili nije vlastita (404).
  editMessage(
    userId: number,
    conversationId: string,
    messageId: string,
    content: string,
    truncateAfter: boolean,
    updatedAt: number,
    now: number
  ): { deleted: number; stale: boolean } | null {
    const msg = this.db
      .prepare('SELECT created_at, edited_at FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?')
      .get(messageId, conversationId, userId) as { created_at: number; edited_at: number | null } | undefined;
    if (!msg) return null;
    if (msg.edited_at !== null && msg.edited_at >= updatedAt) return { deleted: 0, stale: true };
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ? AND user_id = ?')
        .run(content, updatedAt, messageId, userId);
      let deleted = 0;
      if (truncateAfter) {
        const res = this.db
          .prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND created_at > ? AND created_at < ?')
          .run(conversationId, userId, msg.created_at, updatedAt);
        deleted = Number(res.changes);
      }
      this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, userId);
      this.db.exec('COMMIT;');
      return { deleted, stale: false };
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Promjene od kursora "since" (ms): izmijenjeni razgovori i obrisani (tombstone). Najviše "limit" događaja.
  // Ako ima više, "next" je kursor za sljedeću stranicu; događaji sa istim vremenom kao granica idu na sljedeću stranicu.
  changes(userId: number, since: number, limit: number): { upserted: ConversationRow[]; deleted: string[]; next: number | null } {
    const safe = Math.min(Math.max(1, limit), MAX_LIST_LIMIT);
    const up = this.db
      .prepare('SELECT id, title, model, pinned, project_id, updated_at FROM conversations WHERE user_id = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT ?')
      .all(userId, since, safe + 1) as unknown as ConversationRow[];
    const del = this.db
      .prepare('SELECT id, deleted_at AS ts FROM deleted_conversations WHERE user_id = ? AND deleted_at > ? ORDER BY deleted_at ASC LIMIT ?')
      .all(userId, since, safe + 1) as unknown as { id: string; ts: number }[];
    type Ev = { ts: number; kind: 'up' | 'del'; row?: ConversationRow; id?: string };
    const events: Ev[] = [
      ...up.map((row) => ({ ts: row.updated_at, kind: 'up' as const, row })),
      ...del.map((d) => ({ ts: d.ts, kind: 'del' as const, id: d.id })),
    ].sort((a, b) => a.ts - b.ts);
    if (events.length <= safe) {
      return { upserted: events.filter((e) => e.kind === 'up').map((e) => e.row as ConversationRow), deleted: events.filter((e) => e.kind === 'del').map((e) => e.id as string), next: null };
    }
    // Stranica: uzmi prvih "safe" događaja, ali ne dijeli događaje sa istim vremenom na dvije stranice.
    let page = events.slice(0, safe);
    const boundary = page[page.length - 1].ts;
    if (events[safe].ts === boundary) {
      const trimmed = page.filter((e) => e.ts < boundary);
      page = trimmed.length > 0 ? trimmed : events.filter((e) => e.ts === boundary);
    }
    const nextTs = page[page.length - 1].ts;
    return {
      upserted: page.filter((e) => e.kind === 'up').map((e) => e.row as ConversationRow),
      deleted: page.filter((e) => e.kind === 'del').map((e) => e.id as string),
      next: nextTs,
    };
  }

  // Korisnička poruka prije poziva modela. Ponovni upis istog ID-ja ne pravi duplikat.
  insertUserMessage(userId: number, conversationId: string, messageId: string, content: string, now: number): void {
    this.db
      .prepare(
        "INSERT INTO messages (id, conversation_id, user_id, role, content, status, created_at) VALUES (?, ?, ?, 'user', ?, 'complete', ?) ON CONFLICT(id) DO NOTHING"
      )
      .run(messageId, conversationId, userId, content, now);
    this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, userId);
  }

  // Odgovor modela, upsert po id-ju: djelimičan tekst dok posao radi, pa konačan upis (complete, stopped ili error).
  // Radi samo sadržaj te poruke. Upis je u transakciji.
  saveAssistantMessage(userId: number, conversationId: string, messageId: string, msg: AssistantMessage, now: number): void {
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare(
          `INSERT INTO messages (id, conversation_id, user_id, role, content, thinking, status, model, meta_json, created_at)
           VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET content = excluded.content, thinking = excluded.thinking, status = excluded.status,
             model = excluded.model, meta_json = excluded.meta_json`
        )
        .run(messageId, conversationId, userId, msg.content, msg.thinking, msg.status, msg.model, JSON.stringify(msg.meta), now);
      this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, userId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Odgovor modela (complete, stopped ili error). Upis je u transakciji.
  insertAssistantMessage(userId: number, conversationId: string, messageId: string, msg: AssistantMessage, now: number): void {
    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare(
          'INSERT INTO messages (id, conversation_id, user_id, role, content, thinking, status, model, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING'
        )
        .run(messageId, conversationId, userId, 'assistant', msg.content, msg.thinking, msg.status, msg.model, JSON.stringify(msg.meta), now);
      this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, userId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
