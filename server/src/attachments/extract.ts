// Izdvajanje teksta iz priloga. PDF kroz pdfjs-dist (po stranicama), CSV kroz csv-parse (po redovima).
// Greške su AttachmentError sa kodom koji aplikacija prevodi. Tekst se ne logira.
import { parse as parseCsvSync } from 'csv-parse/sync';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import readXlsxFile from 'read-excel-file/node';

export const PDF_MAX_PAGES = 200;
export const CSV_MAX_ROWS = 50000;
// XLSX: najviše 10 listova i 20000 redova ukupno (preko limita upload se odbija, ne skraćuje se tiho).
export const XLSX_MAX_SHEETS = 10;
export const XLSX_MAX_ROWS = 20000;

export class AttachmentError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number
  ) {
    super(code);
    this.name = 'AttachmentError';
  }
}

// Razmaci i prelomi se svode na jedan razmak; prazan tekst ostaje prazan.
export function normalizeText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export interface PdfText {
  // pages[i] je tekst stranice i+1.
  pages: string[];
}

export async function extractPdf(data: Uint8Array): Promise<PdfText> {
  let doc: { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>; destroy(): Promise<void> };
  try {
    doc = await (pdfjs as unknown as { getDocument(p: object): { promise: Promise<typeof doc> } }).getDocument({
      data,
      isEvalSupported: false,
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    }).promise;
  } catch {
    throw new AttachmentError('pdf_invalid', 400);
  }
  try {
    if (doc.numPages > PDF_MAX_PAGES) throw new AttachmentError('too_many_pages', 413);
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const text = content.items.map((it) => (it as { str?: string }).str ?? '').join(' ');
      pages.push(normalizeText(text));
    }
    if (pages.every((t) => t.length === 0)) throw new AttachmentError('no_text', 422);
    return { pages };
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

export interface CsvData {
  header: string[] | null;
  rows: string[][];
  // Broj reda u fajlu za prvi podatak (1-based; zaglavlje je red 1 ako postoji).
  firstLine: number;
}

// Zaglavlje: prvi red ima bar jednu ćeliju koja nije broj.
export function looksLikeHeader(first: string[]): boolean {
  return first.some((c) => c.trim() !== '' && !/^[-+]?[\d.,]+$/.test(c.trim()));
}

export function parseCsv(buf: Buffer): CsvData {
  let records: string[][];
  try {
    records = parseCsvSync(buf, { relax_column_count: true, skip_empty_lines: true, bom: true }) as string[][];
  } catch {
    throw new AttachmentError('csv_invalid', 400);
  }
  if (records.length === 0) throw new AttachmentError('csv_invalid', 400);
  if (records.length > CSV_MAX_ROWS + 1) throw new AttachmentError('too_many_rows', 413);
  const hasHeader = records.length > 1 && looksLikeHeader(records[0]);
  if (hasHeader) {
    return { header: records[0].map((h) => normalizeText(h)), rows: records.slice(1), firstLine: 2 };
  }
  return { header: null, rows: records, firstLine: 1 };
}

export interface XlsxSheet {
  name: string;
  // Redovi kao tekst (vrijednosti, ne formule). Prazni redovi su izostavljeni, pa je redni broj u `lineNumbers`.
  rows: string[][];
  lineNumbers: number[];
  header: string[] | null;
}

// Pretvara ćeliju u tekst: datum u YYYY-MM-DD, prazno u prazan niz.
function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return normalizeText(String(v));
}

// XLSX: čita sve listove (do XLSX_MAX_SHEETS), vrijednosti ćelija (ne formule).
export async function extractXlsx(buf: Buffer): Promise<XlsxSheet[]> {
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(buf)) as unknown as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new AttachmentError('xlsx_invalid', 400);
  }
  if (sheets.length === 0) throw new AttachmentError('xlsx_invalid', 400);
  if (sheets.length > XLSX_MAX_SHEETS) throw new AttachmentError('too_many_sheets', 413);
  const out: XlsxSheet[] = [];
  let total = 0;
  for (const sh of sheets) {
    const rows: string[][] = [];
    const lineNumbers: number[] = [];
    sh.data.forEach((row, i) => {
      const cells = row.map(cellText);
      if (cells.every((c) => c === '')) return;
      rows.push(cells);
      lineNumbers.push(i + 1);
    });
    total += rows.length;
    if (total > XLSX_MAX_ROWS) throw new AttachmentError('too_many_rows', 413);
    const header = rows.length > 1 && looksLikeHeader(rows[0]) ? rows[0] : null;
    out.push({ name: normalizeText(sh.sheet) || 'list', rows, lineNumbers, header });
  }
  return out;
}
