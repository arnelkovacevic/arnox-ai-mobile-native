// Pristup Gmail API-ju: access token se dobija iz šifrovanog refresh tokena i drži SAMO u memoriji (do isteka).
import { decryptSecret } from '../security/secret-box.js';
import { GOOGLE_TOKEN_URL, type FetchLike } from './oauth.js';
import type { GmailStore } from './store.js';

export type GmailAuthError = 'gmail_not_connected' | 'gmail_auth_failed';

export class GmailAccessError extends Error {
  constructor(public readonly code: GmailAuthError) {
    super(code);
    this.name = 'GmailAccessError';
  }
}

// Ostaje 60 s prije isteka, da zahtjev ne padne u sredini.
const SAFETY_MS = 60_000;

export class AccessTokens {
  private readonly cache = new Map<number, { token: string; expiresAt: number }>();

  constructor(
    private readonly store: GmailStore,
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly fetchImpl: FetchLike,
    private readonly now: () => number
  ) {}

  // Važeći access token za korisnika (osvježava se po potrebi). Nikad se ne loguje.
  async get(userId: number): Promise<string> {
    const hit = this.cache.get(userId);
    if (hit && hit.expiresAt > this.now()) return hit.token;
    const cipher = this.store.tokenCipher(userId);
    if (cipher === null) throw new GmailAccessError('gmail_not_connected');
    let refresh: string;
    try {
      refresh = decryptSecret(cipher);
    } catch {
      throw new GmailAccessError('gmail_auth_failed');
    }
    const res = await this.fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refresh,
        grant_type: 'refresh_token',
      }).toString(),
    });
    if (!res.ok) {
      this.cache.delete(userId);
      throw new GmailAccessError('gmail_auth_failed');
    }
    const json = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof json.access_token !== 'string') throw new GmailAccessError('gmail_auth_failed');
    const ttl = typeof json.expires_in === 'number' ? json.expires_in * 1000 : 3_600_000;
    this.cache.set(userId, { token: json.access_token, expiresAt: this.now() + ttl - SAFETY_MS });
    return json.access_token;
  }

  forget(userId: number): void {
    this.cache.delete(userId);
  }
}
