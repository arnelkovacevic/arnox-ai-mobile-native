// Tokovi Gmail veze: pokretanje (ticket), povratak sa Google-a (state + razmjena koda), status i opoziv.
// Odgovori su čisti podaci (kod, status, poruka); HTTP sloj ih samo prikazuje. Ništa se ne logira osim ID-a korisnika i koda greške.
import { decryptSecret, encryptSecret, hasMasterKey } from '../security/secret-box.js';
import { buildAuthUrl, exchangeCode, GoogleOAuthError, revokeToken, type FetchLike } from './oauth.js';
import type { OAuthStates } from './states.js';
import type { GmailStore } from './store.js';
import type { GmailApi } from './api.js';
import type { GmailToolPermissions } from './permissions.js';

export interface GmailConfig {
  clientId?: string;
  clientSecret?: string;
  // Tačno ovo se upisuje u Google Cloud (Web klijent): http://localhost:<PORT>/oauth/google/callback
  redirectUri: string;
}

export interface GmailDeps {
  store: GmailStore;
  states: OAuthStates;
  config: GmailConfig;
  fetch: FetchLike;
  now: () => number;
  log: (line: string) => void;
  // Gmail API i dozvole po alatu (za alate i rute dozvola).
  api?: GmailApi;
  permissions?: GmailToolPermissions;
}

export type StartResult = { ok: true; location: string } | { ok: false; status: number; code: string };

// Pokretanje: ticket (jednokratan, iz CLI-ja na Mac-u) -> state -> URL za Google.
export function startFlow(deps: GmailDeps, ticket: string): StartResult {
  if (!deps.config.clientId || !deps.config.clientSecret || !hasMasterKey()) {
    return { ok: false, status: 503, code: 'gmail_not_configured' };
  }
  const userId = deps.store.consumeTicket(ticket, deps.now());
  if (userId === null) return { ok: false, status: 400, code: 'ticket_invalid' };
  const state = deps.states.create(userId, deps.now());
  deps.log(`GMAIL connect_started user=${userId}`);
  return { ok: true, location: buildAuthUrl({ clientId: deps.config.clientId, redirectUri: deps.config.redirectUri, state }) };
}

export interface PageResult {
  status: number;
  title: string;
  body: string;
}

const OK_PAGE: PageResult = { status: 200, title: 'Gmail', body: 'Gmail je povezan. Možeš zatvoriti ovu stranicu.' };

// Povratak sa Google-a. State je jednokratan i kratko važeći; kod se razmjenjuje odmah.
export async function callbackFlow(deps: GmailDeps, q: { code?: string; state?: string; error?: string }): Promise<PageResult> {
  const fail = (status: number, body: string): PageResult => ({ status, title: 'Gmail', body });
  if (q.error) return fail(400, 'Povezivanje je otkazano u Google-u.');
  const userId = typeof q.state === 'string' ? deps.states.consume(q.state, deps.now()) : null;
  if (userId === null) return fail(400, 'Veza je istekla ili nije važeća. Pokreni povezivanje ponovo.');
  if (typeof q.code !== 'string' || q.code.length === 0 || !deps.config.clientId || !deps.config.clientSecret || !hasMasterKey()) {
    return fail(400, 'Povezivanje nije podešeno.');
  }
  try {
    const result = await exchangeCode(deps.fetch, {
      clientId: deps.config.clientId,
      clientSecret: deps.config.clientSecret,
      redirectUri: deps.config.redirectUri,
      code: q.code,
    });
    deps.store.save(userId, result.email, encryptSecret(result.refreshToken), deps.now());
    deps.log(`GMAIL connected user=${userId}`);
    return OK_PAGE;
  } catch (err) {
    const code = err instanceof GoogleOAuthError ? err.code : 'oauth_failed';
    deps.log(`GMAIL connect_failed user=${userId} code=${code}`);
    return fail(502, 'Povezivanje nije uspjelo. Pokreni ga ponovo.');
  }
}

export interface GmailStatus {
  connected: boolean;
  email?: string;
  connectedAt?: number;
}

// Status bez ikakvih tajni (nema tokena, nema koda).
export function statusFlow(deps: GmailDeps, userId: number): GmailStatus {
  const conn = deps.store.connection(userId);
  if (!conn) return { connected: false };
  const out: GmailStatus = { connected: true, connectedAt: conn.connected_at };
  if (conn.email) out.email = conn.email;
  return out;
}

// Opoziv: pokuša da opozove token na Google-u, pa briše šifrovani token. Lokalno brisanje se uvijek radi.
export async function disconnectFlow(deps: GmailDeps, userId: number): Promise<{ connected: false; revoked: boolean }> {
  const cipher = deps.store.tokenCipher(userId);
  if (cipher === null) return { connected: false, revoked: false };
  let revoked = false;
  try {
    revoked = await revokeToken(deps.fetch, decryptSecret(cipher));
  } catch {
    revoked = false;
  }
  deps.store.remove(userId);
  deps.log(`GMAIL disconnected user=${userId} revoked=${revoked}`);
  return { connected: false, revoked };
}
