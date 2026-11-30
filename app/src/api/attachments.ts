// Prilozi na serveru: upload (multipart) i brisanje. Fajl ide samo na adresu servera koju je korisnik upisao.
// Koristi ugrađeni fetch, jer on šalje fajl iz lokalne putanje (uri) u React Native-u.

export type AttachmentErrorCode =
  | 'no_text'
  | 'too_many_pages'
  | 'too_many_rows'
  | 'pdf_invalid'
  | 'csv_invalid'
  | 'too_large'
  | 'unsupported_type'
  | 'unauthorized'
  | 'network'
  | 'server_error';

export class AttachmentApiError extends Error {
  constructor(public readonly code: AttachmentErrorCode) {
    super(code);
    this.name = 'AttachmentApiError';
  }
}

export interface UploadedAttachment {
  serverId: number;
  kind: 'pdf' | 'csv';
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
    case 'too_large':
    case 'unsupported_type':
      return code;
    default:
      return 'server_error';
  }
}

export async function uploadAttachment(serverUrl: string, token: string, file: PickedFile): Promise<UploadedAttachment> {
  const form = new FormData();
  // React Native prima objekat sa uri-jem za fajl iz lokalnog sistema.
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  } catch {
    throw new AttachmentApiError('network');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401) throw new AttachmentApiError('unauthorized');
  if (!res.ok) throw new AttachmentApiError(mapCode(typeof body.error === 'string' ? body.error : undefined));
  return {
    serverId: Number(body.attachment_id),
    kind: body.kind === 'pdf' ? 'pdf' : 'csv',
    name: String(body.name ?? file.name),
    size: Number(body.size ?? 0),
    units: Number(body.pages ?? body.rows ?? 0),
    chunks: Number(body.chunks ?? 0),
  };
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
