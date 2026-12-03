// Gmail REST API (users/me). Svaki poziv ide sa access tokenom korisnika. Tekst poruka se ne loguje.
import type { FetchLike } from './oauth.js';
import type { AccessTokens } from './access.js';

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
export const GMAIL_API_TIMEOUT_MS = 15_000;

export class GmailApiError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code);
    this.name = 'GmailApiError';
  }
}

export class GmailApi {
  constructor(private readonly tokens: AccessTokens, private readonly fetchImpl: FetchLike) {}

  async call<T = unknown>(userId: number, method: string, path: string, body?: unknown): Promise<T> {
    const token = await this.tokens.get(userId);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GMAIL_API_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(`${BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (res.status === 401) {
        this.tokens.forget(userId);
        throw new GmailApiError('gmail_auth_failed', 401);
      }
      if (res.status === 404) throw new GmailApiError('gmail_not_found', 404);
      if (!res.ok) throw new GmailApiError('gmail_request_failed', res.status);
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof GmailApiError) throw err;
      throw new GmailApiError(controller.signal.aborted ? 'gmail_timeout' : 'gmail_request_failed', 0);
    } finally {
      clearTimeout(timer);
    }
  }
}

// Poruka za slanje: zaglavlja bez CR/LF (zaštita od ubacivanja zaglavlja), tekst UTF-8, Subject po RFC 2047.
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export function parseRecipients(raw: string): string[] | null {
  const list = raw.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  if (list.length === 0 || list.length > 10) return null;
  return list.every((a) => EMAIL_RE.test(a) && a.length <= 320) ? list : null;
}

function cleanHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeHeader(value: string): string {
  const clean = cleanHeader(value);
  // ASCII ide direktno; ostalo se kodira po RFC 2047.
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

export function buildRawMessage(p: { to: string[]; subject: string; body: string; cc?: string[]; extraHeaders?: string[] }): string {
  const lines = [
    `To: ${p.to.join(', ')}`,
    ...(p.cc && p.cc.length > 0 ? [`Cc: ${p.cc.join(', ')}`] : []),
    `Subject: ${encodeHeader(p.subject)}`,
    // Dodatna zaglavlja (npr. In-Reply-To za odgovor): bez CR/LF.
    ...(p.extraHeaders ?? []).map(cleanHeader),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(p.body, 'utf8').toString('base64'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

// Tekst iz poruke (prvi text/plain dio), ograničen na zadani broj znakova.
interface Part {
  mimeType?: string;
  body?: { data?: string };
  parts?: Part[];
}
export function plainTextOf(payload: Part | undefined, maxChars: number): string {
  if (!payload) return '';
  const stack: Part[] = [payload];
  while (stack.length > 0) {
    const p = stack.shift() as Part;
    if (p.mimeType === 'text/plain' && p.body?.data) {
      return Buffer.from(p.body.data, 'base64url').toString('utf8').slice(0, maxChars);
    }
    if (p.parts) stack.push(...p.parts);
  }
  return '';
}

export function headerOf(headers: { name: string; value: string }[] | undefined, name: string): string {
  return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
}
