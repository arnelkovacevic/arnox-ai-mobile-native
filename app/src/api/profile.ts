// Profil na serveru: čitanje, izmjena imena i nadimka, slika. Zahtjevi idu samo na adresu servera, uz sesiju.
// Greške su ProfileApiError sa kodom; aplikacija ne prikazuje "nema veze" za greške servera.
import { Platform } from 'react-native';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { toBase64 } from '@/api/favicon';

export type ProfileErrorCode = 'network' | 'timeout' | 'unauthorized' | 'too_large' | 'unsupported_type' | 'invalid' | 'server';

export class ProfileApiError extends Error {
  constructor(public readonly code: ProfileErrorCode) {
    super(code);
    this.name = 'ProfileApiError';
  }
}

export interface ServerProfile {
  id: number;
  email: string;
  isAdmin: boolean;
  fullName: string | null;
  nickname: string | null;
  hasAvatar: boolean;
  // Jezik korisnika (bs, it, en, de), vezan za račun.
  language: 'bs' | 'it' | 'en' | 'de';
  // Je li korisnik ručno izabrao jezik (ako nije, važi jezik telefona).
  languageChosen: boolean;
}

const TIMEOUT_MS = 15000;

// Jedan zahtjev sa vremenskim ograničenjem. Prekid je timeout, ostalo je greška mreže.
async function send(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new ProfileApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

function mapStatus(status: number, body: Record<string, unknown>): ProfileErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 413) return 'too_large';
  if (status === 415) return 'unsupported_type';
  if (status === 400) return 'invalid';
  return 'server';
}

// Profil vlastitog računa (GET /auth/me).
export async function fetchProfile(serverUrl: string, token: string): Promise<ServerProfile> {
  const res = await send(`${serverUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const body = (await res.json().catch(() => ({}))) as { user?: Record<string, unknown> };
  if (!res.ok || !body.user) throw new ProfileApiError(mapStatus(res.status, {}));
  const u = body.user;
  return {
    id: Number(u.id),
    email: String(u.email ?? ''),
    isAdmin: u.is_admin === true,
    fullName: typeof u.full_name === 'string' ? u.full_name : null,
    nickname: typeof u.nickname === 'string' ? u.nickname : null,
    hasAvatar: u.has_avatar === true,
    languageChosen: u.language_chosen === true,
    language: (['bs', 'it', 'en', 'de'] as const).includes(u.language as never) ? (u.language as ServerProfile['language']) : 'bs',
  };
}

// Izmjena imena i nadimka (PATCH). Prazan string briše vrijednost.
export async function patchProfile(
  serverUrl: string,
  token: string,
  patch: { fullName?: string; nickname?: string; language?: ServerProfile['language'] }
): Promise<void> {
  const body: Record<string, string> = {};
  if (patch.fullName !== undefined) body.full_name = patch.fullName;
  if (patch.nickname !== undefined) body.nickname = patch.nickname;
  if (patch.language !== undefined) body.language = patch.language;
  const res = await send(`${serverUrl}/auth/profile`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ProfileApiError(mapStatus(res.status, data));
  }
}

// Slika profila: sirovi bajtovi (JPEG ili PNG, do 256 KB). Na telefonu iz lokalne putanje (binarni sadržaj).
export async function putAvatar(serverUrl: string, token: string, fileUri: string, mimeType: string): Promise<void> {
  if (Platform.OS !== 'web') {
    try {
      const res = await LegacyFileSystem.uploadAsync(`${serverUrl}/auth/avatar`, fileUri, {
        httpMethod: 'PUT',
        uploadType: LegacyFileSystem.FileSystemUploadType.BINARY_CONTENT,
        mimeType,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status < 200 || res.status >= 300) throw new ProfileApiError(mapStatus(res.status, {}));
      return;
    } catch (err) {
      if (err instanceof ProfileApiError) throw err;
      throw new ProfileApiError('network');
    }
  }
  const blob = await (await fetch(fileUri)).blob();
  const res = await send(`${serverUrl}/auth/avatar`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': mimeType }, body: blob });
  if (!res.ok) throw new ProfileApiError(mapStatus(res.status, {}));
}

// Slika profila kao data-URI (za prikaz). Null ako nema slike.
export async function fetchAvatarDataUri(serverUrl: string, token: string): Promise<string | null> {
  const res = await send(`${serverUrl}/auth/avatar`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new ProfileApiError(mapStatus(res.status, {}));
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  const bytes = new Uint8Array(await res.arrayBuffer());
  return `data:${type};base64,${toBase64(bytes)}`;
}
