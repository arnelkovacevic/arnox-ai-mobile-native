// Google OAuth (Web klijent): URL za prijavu, razmjena koda za token i opoziv. Samo gmail.modify i gmail.send
// (plus openid i email da se zna koji nalog je povezan). Tajne dolaze iz .env i nikad se ne logiraju.

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
// Bez mail.google.com (trajno brisanje, namjerno isključeno). gmail.modify: čitanje, labele, koš.
// gmail.compose: nacrti (drafts). gmail.send: slanje.
export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'openid',
  'email',
];

// Najmanji oblik fetch-a koji koristimo (u testovima se zamjenjuje).
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type GoogleOAuthErrorCode = 'oauth_exchange_failed' | 'oauth_no_refresh_token' | 'oauth_revoke_failed';

export class GoogleOAuthError extends Error {
  constructor(public readonly code: GoogleOAuthErrorCode) {
    super(code);
    this.name = 'GoogleOAuthError';
  }
}

// URL na koji se šalje korisnik. prompt=consent i access_type=offline da Google uvijek vrati refresh token.
export function buildAuthUrl(p: { clientId: string; redirectUri: string; state: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state: p.state,
  });
  return `${GOOGLE_AUTH_URL}?${q.toString()}`;
}

// Email iz id_tokena (samo payload, bez tokena). Token dolazi direktno od Google-a preko TLS-a, pa se potpis ne provjerava.
export function emailFromIdToken(idToken: string): string | null {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { email?: unknown };
    return typeof payload.email === 'string' && payload.email.length <= 320 ? payload.email : null;
  } catch {
    return null;
  }
}

export interface ExchangeResult {
  refreshToken: string;
  email: string | null;
}

// Razmjena jednokratnog koda za tokene. Refresh token mora postojati, inače je greška.
export async function exchangeCode(
  fetchImpl: FetchLike,
  p: { clientId: string; clientSecret: string; redirectUri: string; code: string }
): Promise<ExchangeResult> {
  const body = new URLSearchParams({
    code: p.code,
    client_id: p.clientId,
    client_secret: p.clientSecret,
    redirect_uri: p.redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) throw new GoogleOAuthError('oauth_exchange_failed');
  const json = (await res.json()) as { refresh_token?: unknown; id_token?: unknown };
  if (typeof json.refresh_token !== 'string' || json.refresh_token.length === 0) throw new GoogleOAuthError('oauth_no_refresh_token');
  const email = typeof json.id_token === 'string' ? emailFromIdToken(json.id_token) : null;
  return { refreshToken: json.refresh_token, email };
}

// Opoziv refresh tokena na Google-u. Vraća true ako je Google potvrdio.
export async function revokeToken(fetchImpl: FetchLike, refreshToken: string): Promise<boolean> {
  const res = await fetchImpl(GOOGLE_REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: refreshToken }).toString(),
  });
  return res.ok;
}
