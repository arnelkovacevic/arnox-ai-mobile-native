import { isUuidV4 } from './history/ids.js';
// Validacija zahtjeva za /chat i pisanje SSE događaja.
// Greške validacije ne sadrže vrijednosti poruka (samo naziv polja).
import type { ServerResponse } from 'node:http';

export const CHAT_LIMITS = {
  maxMessages: 50,
  maxMessageChars: 8000,
  maxTotalChars: 32000,
  maxModelChars: 100,
} as const;

const ROLES = ['system', 'user', 'assistant'] as const;
export type ChatRole = (typeof ROLES)[number];

export interface ChatBody {
  model: string;
  messages: { role: ChatRole; content: string }[];
  options?: { temperature?: number };
  tools?: boolean;
  enabledTools?: string[];
  // Id-jevi priloga razgovora (samo ako je alat search_attachment uključen).
  attachments?: number[];
  // Prilozi uz korisničku poruku (veza na serveru, najviše 5).
  attachmentIds?: number[];
  // Upis razgovora na serveru (faza 2). Sva tri su UUID v4; sva tri ili nijedno.
  conversationId?: string;
  userMessageId?: string;
  assistantMessageId?: string;
  // Razmišljanje modela (thinking). Zadano isključeno: inače sadržaj stiže tek nakon dugog razmišljanja.
  think?: boolean;
}

export type ValidationResult = { ok: true; value: ChatBody } | { ok: false; field: string; reason: string };

const MODEL_PATTERN = /^[A-Za-z0-9._:/-]+$/;
const ALLOWED_TOP_KEYS = new Set([
  'model',
  'messages',
  'options',
  'think',
  'tools',
  'enabledTools',
  'attachments',
  'attachment_ids',
  'conversation_id',
  'user_message_id',
  'assistant_message_id',
]);
export const MAX_ATTACHMENTS = 20;

export const MAX_ENABLED_TOOLS = 20;
const TOOL_NAME_PATTERN = /^[a-z_]{1,40}$/;

function fail(field: string, reason: string): ValidationResult {
  return { ok: false, field, reason };
}

export function validateChatBody(raw: unknown): ValidationResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail('body', 'Tijelo mora biti JSON objekat.');
  }
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (!ALLOWED_TOP_KEYS.has(key)) return fail(key, 'Nepoznato polje.');
  }

  const model = body.model;
  if (typeof model !== 'string' || model.length === 0 || model.length > CHAT_LIMITS.maxModelChars) {
    return fail('model', 'Naziv modela je obavezan (1 do 100 znakova).');
  }
  if (!MODEL_PATTERN.test(model)) return fail('model', 'Naziv modela sadrži nedozvoljene znakove.');

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return fail('messages', 'Potrebna je bar jedna poruka.');
  }
  if (messages.length > CHAT_LIMITS.maxMessages) {
    return fail('messages', `Najviše ${CHAT_LIMITS.maxMessages} poruka.`);
  }

  const cleaned: { role: ChatRole; content: string }[] = [];
  let total = 0;
  for (const item of messages) {
    if (typeof item !== 'object' || item === null) return fail('messages', 'Neispravna poruka.');
    const m = item as Record<string, unknown>;
    if (typeof m.role !== 'string' || !(ROLES as readonly string[]).includes(m.role)) {
      return fail('messages.role', 'Uloga mora biti system, user ili assistant.');
    }
    if (typeof m.content !== 'string' || m.content.length === 0) {
      return fail('messages.content', 'Sadržaj poruke ne smije biti prazan.');
    }
    if (m.content.length > CHAT_LIMITS.maxMessageChars) {
      return fail('messages.content', `Poruka može imati najviše ${CHAT_LIMITS.maxMessageChars} znakova.`);
    }
    total += m.content.length;
    cleaned.push({ role: m.role as ChatRole, content: m.content });
  }
  if (total > CHAT_LIMITS.maxTotalChars) {
    return fail('messages', `Ukupno najviše ${CHAT_LIMITS.maxTotalChars} znakova.`);
  }

  let options: ChatBody['options'];
  if (body.options !== undefined) {
    const o = body.options as Record<string, unknown>;
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return fail('options', 'Neispravne opcije.');
    for (const key of Object.keys(o)) {
      if (key !== 'temperature') return fail('options', 'Nepoznata opcija.');
    }
    if (o.temperature !== undefined) {
      if (typeof o.temperature !== 'number' || !Number.isFinite(o.temperature) || o.temperature < 0 || o.temperature > 2) {
        return fail('options.temperature', 'Temperatura mora biti broj od 0 do 2.');
      }
    }
    options = { temperature: o.temperature as number | undefined };
  }

  let think: boolean | undefined;
  if (body.think !== undefined) {
    if (typeof body.think !== 'boolean') return fail('think', 'Polje think mora biti true ili false.');
    think = body.think;
  }

  let tools: boolean | undefined;
  if (body.tools !== undefined) {
    if (typeof body.tools !== 'boolean') return fail('tools', 'Polje tools mora biti true ili false.');
    tools = body.tools;
  }

  // enabledTools: lista imena. Nepoznata imena se NE odbijaju (ignorišu se u handleru).
  let enabledTools: string[] | undefined;
  if (body.enabledTools !== undefined) {
    const list = body.enabledTools;
    if (!Array.isArray(list) || list.length > MAX_ENABLED_TOOLS) {
      return fail('enabledTools', `Polje enabledTools mora biti niz od najviše ${MAX_ENABLED_TOOLS} imena.`);
    }
    for (const name of list) {
      if (typeof name !== 'string' || !TOOL_NAME_PATTERN.test(name)) {
        return fail('enabledTools', 'Ime alata mora biti tekst od malih slova i _ (do 40 znakova).');
      }
    }
    enabledTools = list as string[];
  }

  // attachments: id-jevi priloga (pozitivni cijeli brojevi), najviše 20.
  let attachments: number[] | undefined;
  if (body.attachments !== undefined) {
    const list = body.attachments;
    if (!Array.isArray(list) || list.length > MAX_ATTACHMENTS) {
      return fail('attachments', `Polje attachments mora biti niz od najviše ${MAX_ATTACHMENTS} brojeva.`);
    }
    for (const id of list) {
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
        return fail('attachments', 'Id priloga mora biti pozitivan cijeli broj.');
      }
    }
    attachments = [...new Set(list as number[])];
  }

  // attachment_ids: prilozi uz poruku (najviše 5). Server ih veže za korisničku poruku.
  let attachmentIds: number[] | undefined;
  if (body.attachment_ids !== undefined) {
    const list = body.attachment_ids;
    if (!Array.isArray(list) || list.length > 5) return fail('attachment_ids', 'Polje attachment_ids mora biti niz od najviše 5 brojeva.');
    for (const id of list) {
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return fail('attachment_ids', 'Id priloga mora biti pozitivan cijeli broj.');
    }
    attachmentIds = [...new Set(list as number[])];
  }

  // Upis na serveru: ako je jedan ID poslan, moraju sva tri, i svi moraju biti UUID v4.
  const ids = [body.conversation_id, body.user_message_id, body.assistant_message_id];
  const sent = ids.filter((v) => v !== undefined).length;
  let conversationId: string | undefined;
  let userMessageId: string | undefined;
  let assistantMessageId: string | undefined;
  if (sent > 0) {
    if (sent !== 3) return fail('conversation_id', 'Polja conversation_id, user_message_id i assistant_message_id moraju biti poslana zajedno.');
    if (!isUuidV4(body.conversation_id) || !isUuidV4(body.user_message_id) || !isUuidV4(body.assistant_message_id)) {
      return fail('conversation_id', 'ID-jevi razgovora i poruka moraju biti UUID v4.');
    }
    conversationId = body.conversation_id;
    userMessageId = body.user_message_id;
    assistantMessageId = body.assistant_message_id;
  }

  return {
    ok: true,
    value: { model, messages: cleaned, options, think, tools, enabledTools, attachments, attachmentIds, conversationId, userMessageId, assistantMessageId },
  };
}

// Jedan SSE događaj. Podaci su JSON (jedan red), pa višelinijski tekst nema problema.
export function writeSse(res: ServerResponse, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function writeComment(res: ServerResponse, text: string): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`: ${text}\n\n`);
}
