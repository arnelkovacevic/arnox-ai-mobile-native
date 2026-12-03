// Prilozi na serveru: upload (multipart) i brisanje. Fajl ide samo na adresu servera koju je korisnik upisao.

import { Platform } from 'react-native';
import * as LegacyFileSystem from 'expo-file-system/legacy';

export type AttachmentErrorCode =
  | 'no_text'
  | 'too_many_pages'
  | 'too_many_rows'
  | 'pdf_invalid'
  | 'csv_invalid'
  | 'xlsx_invalid'
  | 'too_many_sheets'
  | 'too_large'
  | 'unsupported_type'
  | 'unauthorized'
  | 'network'
  | 'timeout'
  | 'server_error';

export class AttachmentApiError extends Error {
  // detail: kod koji je server vratio (za greške koje aplikacija nema poseban tekst).
  constructor(
    public readonly code: AttachmentErrorCode,
    public readonly detail?: string
  ) {
    super(code);
    this.name = 'AttachmentApiError';
  }
}

// Otpremanje može trajati dugo za veći fajl preko mobilne veze.
export const UPLOAD_TIMEOUT_MS = 120_000;

export interface UploadedAttachment {
  serverId: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'image';
  name: string;
  size: number;
  units: number;
  chunks: number;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

function mapCode(code: string | undefined): AttachmentErrorCode {
  switch (code) {
    case 'no_text':
    case 'too_many_pages':
    case 'too_many_rows':
    case 'pdf_invalid':
    case 'csv_invalid':
    case 'xlsx_invalid':
    case 'too_many_sheets':
    case 'too_large':
    case 'unsupported_type':
      return code;
    default:
      return 'server_error';
  }
}

// Slanje fajla na telefonu ide kroz expo-file-system (multipart iz lokalne putanje). Obični fetch sa FormData
// objektom za lokalni fajl je na telefonu padao odmah ("Network request failed"), pa se ne koristi za native.
// Na webu nema lokalne putanje, pa se ostaje na fetch-u sa FormData.
async function sendFile(url: string, token: string, file: PickedFile): Promise<{ status: number; text: string }> {
  if (Platform.OS !== 'web') {
    // Kopija u posebnoj mapi u kešu, sa tačnim imenom fajla: ime u multipart zahtjevu dolazi iz putanje.
    const safe = file.name.replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120) || 'dokument';
    const dir = `${LegacyFileSystem.cacheDirectory ?? ''}uploads-${Date.now()}/`;
    const copy = `${dir}${safe}`;
    await LegacyFileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await LegacyFileSystem.copyAsync({ from: file.uri, to: copy });
    try {
      const task = LegacyFileSystem.uploadAsync(url, copy, {
        httpMethod: 'POST',
        uploadType: LegacyFileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: file.mimeType,
        headers: { Authorization: `Bearer ${token}` },
      });
      const res = await withTimeout(task, UPLOAD_TIMEOUT_MS);
      return { status: res.status, text: res.body };
    } finally {
      await LegacyFileSystem.deleteAsync(dir, { idempotent: true }).catch(() => undefined);
    }
  }
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, signal: controller.signal });
    return { status: res.status, text: await res.text() };
  } catch {
    throw new AttachmentApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

// Isteče li vrijeme, javlja se kao timeout. Svaka druga greška native zadatka je greška mreže.
function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AttachmentApiError('timeout')), ms);
  });
  return Promise.race([task, timeout])
    .catch((err: unknown) => {
      if (err instanceof AttachmentApiError) throw err;
      throw new AttachmentApiError('network');
    })
    .finally(() => clearTimeout(timer));
}

export async function uploadAttachment(serverUrl: string, token: string, file: PickedFile): Promise<UploadedAttachment> {
  const started = Date.now();
  let sent: { status: number; text: string };
  try {
    sent = await sendFile(`${serverUrl}/upload`, token, file);
  } catch (err) {
    const code = err instanceof AttachmentApiError ? err.code : 'network';
    if (__DEV__) console.warn('[upload] fetch nije uspio', { code, ms: Date.now() - started, type: file.mimeType });
    throw err instanceof AttachmentApiError ? err : new AttachmentApiError('network');
  }
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(sent.text) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (sent.status === 401) throw new AttachmentApiError('unauthorized');
  if (sent.status < 200 || sent.status >= 300) {
    const code = typeof body.error === 'string' ? body.error : undefined;
    throw new AttachmentApiError(mapCode(code), code);
  }
  return uploadResult(body, file);
}

function uploadResult(body: Record<string, unknown>, file: PickedFile): UploadedAttachment {
  return {
    serverId: Number(body.attachment_id),
    kind: body.kind === 'pdf' || body.kind === 'xlsx' ? body.kind : 'csv',
    name: String(body.name ?? file.name),
    size: Number(body.size ?? 0),
    units: Number(body.pages ?? body.rows ?? 0),
    chunks: Number(body.chunks ?? 0),
  };
}

// Upload slike: JSON { data (base64), mime }. Server provjerava tip po sadržaju i vraća { id, kind, mime, bytes }.
export async function uploadImage(serverUrl: string, token: string, img: { data: string; mime: 'image/jpeg' | 'image/png' }, name: string): Promise<UploadedAttachment> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/attachments/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: img.data, mime: img.mime }),
      signal: controller.signal,
    });
  } catch {
    throw new AttachmentApiError(controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (res.status === 401) throw new AttachmentApiError('unauthorized');
  if (!res.ok) {
    const code = typeof body.error === 'string' ? body.error : undefined;
    // Sadržaj slike ne odgovara tipu (npr. HEIC) je isto kao nepodržan tip za korisnika.
    throw new AttachmentApiError(mapCode(code === 'image_mismatch' ? 'unsupported_type' : code), code);
  }
  return { serverId: Number(body.id), kind: 'image', name, size: Number(body.bytes ?? 0), units: 0, chunks: 0 };
}

export async function deleteAttachment(serverUrl: string, token: string, serverId: number): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/attachments/${serverId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new AttachmentApiError('network');
  }
  // 404: već obrisano na serveru; lokalni zapis se svejedno briše.
  if (res.status === 404) return;
  if (res.status === 401) throw new AttachmentApiError('unauthorized');
  if (!res.ok) throw new AttachmentApiError('server_error');
}
