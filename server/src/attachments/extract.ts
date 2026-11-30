// Izdvajanje teksta iz priloga. PDF kroz pdfjs-dist (po stranicama), CSV kroz csv-parse (po redovima).
// Greške su AttachmentError sa kodom koji aplikacija prevodi. Tekst se ne logira.
import { parse as parseCsvSync } from 'csv-parse/sync';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

export const PDF_MAX_PAGES = 200;
export const CSV_MAX_ROWS = 50000;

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
function looksLikeHeader(first: string[]): boolean {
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
