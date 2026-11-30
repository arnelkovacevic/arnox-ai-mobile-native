// Upload priloga (multipart, jedan fajl). Limit 10 MB i 200 stranica PDF-a. Obrada je na serveru.
import type { IncomingMessage } from 'node:http';
import { basename } from 'node:path';
import Busboy from 'busboy';
import { AttachmentError, extractPdf, parseCsv } from './extract.js';
import { chunkPages, chunkRows } from './chunk.js';
import type { AttachmentStore } from './store.js';
import { UPLOAD_MAX_BYTES } from '../config.js';


export interface UploadResponse {
  status: number;
  body: Record<string, unknown>;
}

export function safeName(raw: string): string {
  const base = basename(raw).replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim().slice(0, 120);
  return base.length > 0 ? base : 'dokument';
}

export function readUpload(req: IncomingMessage, store: AttachmentStore): Promise<UploadResponse> {
  return new Promise((resolve) => {
    const ct = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!ct.startsWith('multipart/form-data')) {
      req.resume();
      resolve({ status: 415, body: { error: 'unsupported_media_type' } });
      return;
    }
    let bb: ReturnType<typeof Busboy>;
    try {
      bb = Busboy({ headers: req.headers, limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 2, parts: 4 } });
    } catch {
      req.resume();
      resolve({ status: 400, body: { error: 'invalid_request' } });
      return;
    }
    let fileName = '';
    let mime = '';
    let tooLarge = false;
    let sawFile = false;
    const chunks: Buffer[] = [];

    bb.on('file', (field, stream, info) => {
      if (field !== 'file' || sawFile) {
        stream.resume();
        return;
      }
      sawFile = true;
      fileName = info.filename ?? '';
      mime = (info.mimeType ?? '').toLowerCase();
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('limit', () => {
        tooLarge = true;
      });
    });
    bb.on('error', () => resolve({ status: 400, body: { error: 'invalid_request' } }));
    bb.on('close', () => {
      void finish();
    });

    async function finish(): Promise<void> {
      if (tooLarge) return resolve({ status: 413, body: { error: 'too_large' } });
      if (!sawFile || chunks.length === 0) return resolve({ status: 400, body: { error: 'missing_file' } });
      const kind: 'pdf' | 'csv' | null = mime === 'application/pdf' ? 'pdf' : mime === 'text/csv' || mime === 'text/plain' ? 'csv' : null;
      if (!kind) return resolve({ status: 415, body: { error: 'unsupported_type' } });
      const buf = Buffer.concat(chunks);
      const name = safeName(fileName);
      try {
        let units: number;
        let pieces;
        if (kind === 'pdf') {
          const text = await extractPdf(new Uint8Array(buf));
          pieces = chunkPages(text.pages);
          units = text.pages.length;
        } else {
          const csv = parseCsv(buf);
          pieces = chunkRows(csv.header, csv.rows, csv.firstLine);
          units = csv.rows.length;
        }
        const id = store.insert({ kind, name, size: buf.length, units }, pieces);
        resolve({
          status: 200,
          body: {
            attachment_id: id,
            kind,
            name,
            size: buf.length,
            ...(kind === 'pdf' ? { pages: units } : { rows: units }),
            chunks: pieces.length,
          },
        });
      } catch (err) {
        if (err instanceof AttachmentError) return resolve({ status: err.status, body: { error: err.code } });
        resolve({ status: 500, body: { error: 'server_error' } });
      }
    }

    req.pipe(bb);
  });
}
