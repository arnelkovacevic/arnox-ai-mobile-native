// Upload priloga (multipart, jedan fajl): PDF, CSV i XLSX. Limit 10 MB (provjera u Busboy-u i u ruti).
// Prilog se vezuje za korisnika iz sesije (ownerId), nikad iz tijela zahtjeva. Tekst se ne logira.
import type { IncomingMessage } from 'node:http';
import { basename } from 'node:path';
import Busboy from 'busboy';
import { AttachmentError, extractPdf, extractXlsx, parseCsv, normalizeText } from './extract.js';
import { chunkPages, chunkRows, chunkSheet, type Chunk } from './chunk.js';
import type { AttachmentStore, UnitRow } from './store.js';
import { UPLOAD_MAX_BYTES } from '../config.js';

export interface UploadResponse {
  status: number;
  body: Record<string, unknown>;
}

export type AttachmentKind = 'pdf' | 'csv' | 'xlsx';

// MIME tipovi koje server prihvata. Ostalo se odbija sa 415.
export function kindOfMime(mime: string): AttachmentKind | null {
  const m = mime.toLowerCase();
  if (m === 'application/pdf') return 'pdf';
  if (m === 'text/csv' || m === 'text/comma-separated-values' || m === 'text/plain') return 'csv';
  if (m === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  return null;
}

export function safeName(raw: string): string {
  const base = basename(raw).replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim().slice(0, 120);
  return base.length > 0 ? base : 'dokument';
}

interface Parsed {
  units: number;
  chunks: Chunk[];
  unitRows: UnitRow[];
  summary: unknown;
  body: Record<string, unknown>;
}

// Pretvara fajl u dijelove za pretragu, jedinice za čitanje i sažetak. Greške su AttachmentError.
async function parseByKind(kind: AttachmentKind, buf: Buffer): Promise<Parsed> {
  if (kind === 'pdf') {
    const text = await extractPdf(new Uint8Array(buf));
    const unitRows: UnitRow[] = [];
    text.pages.forEach((t, i) => {
      if (t.length > 0) unitRows.push({ sheet: '', n: i + 1, text: t });
    });
    const firstText = text.pages.find((t) => t.length > 0)?.slice(0, 800) ?? '';
    return {
      units: text.pages.length,
      chunks: chunkPages(text.pages),
      unitRows,
      summary: { pages: text.pages.length, firstText },
      body: { pages: text.pages.length },
    };
  }
  if (kind === 'csv') {
    const csv = parseCsv(buf);
    const unitRows: UnitRow[] = csv.rows.map((r, i) => ({
      sheet: '',
      n: csv.firstLine + i,
      text: r.map((v) => normalizeText(v)).join(' | '),
    }));
    return {
      units: csv.rows.length,
      chunks: chunkRows(csv.header, csv.rows, csv.firstLine),
      unitRows,
      summary: {
        columns: csv.header,
        rows: csv.rows.length,
        first5: unitRows.slice(0, 5).map((u) => u.text),
      },
      body: { rows: csv.rows.length },
    };
  }
  // XLSX: svaki list posebno (naziv, redovi, kolone, prvih 5 redova).
  const sheets = await extractXlsx(buf);
  const chunks: Chunk[] = [];
  const unitRows: UnitRow[] = [];
  let total = 0;
  const sheetSummaries = sheets.map((sh) => {
    total += sh.rows.length;
    sh.rows.forEach((r, i) => unitRows.push({ sheet: sh.name, n: sh.lineNumbers[i], text: r.filter((v) => v !== '').join(' | ') }));
    // Zaglavlje se ne ponavlja u dijelovima za pretragu (ima ga oznaka kolona).
    const dataRows = sh.header ? sh.rows.slice(1) : sh.rows;
    const dataLines = sh.header ? sh.lineNumbers.slice(1) : sh.lineNumbers;
    chunks.push(...chunkSheet(sh.name, sh.header, dataRows, dataLines));
    return {
      name: sh.name,
      rows: sh.rows.length,
      columns: sh.header,
      first5: sh.rows.slice(0, 5).map((r) => r.filter((v) => v !== '').join(' | ')),
    };
  });
  return {
    units: total,
    chunks,
    unitRows,
    summary: { sheets: sheetSummaries },
    body: { rows: total, sheets: sheets.length },
  };
}

export function readUpload(req: IncomingMessage, store: AttachmentStore, ownerId: number): Promise<UploadResponse> {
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
      const kind = kindOfMime(mime);
      if (!kind) return resolve({ status: 415, body: { error: 'unsupported_type' } });
      const buf = Buffer.concat(chunks);
      if (buf.length > UPLOAD_MAX_BYTES) return resolve({ status: 413, body: { error: 'too_large' } });
      const name = safeName(fileName);
      try {
        const parsed = await parseByKind(kind, buf);
        const id = store.insert(
          { ownerId, kind, name, size: buf.length, units: parsed.units, summary: parsed.summary },
          parsed.chunks,
          parsed.unitRows
        );
        resolve({
          status: 200,
          body: {
            attachment_id: id,
            kind,
            name,
            size: buf.length,
            ...parsed.body,
            chunks: parsed.chunks.length,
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
