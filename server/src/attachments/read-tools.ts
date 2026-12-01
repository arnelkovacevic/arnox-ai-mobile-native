// Alati za čitanje priloga: describe_attachment (tabele i sažetak), read_rows (redovi lista ili CSV-a),
// read_pages (stranice PDF-a). Svi provjeravaju vlasnika (tuđi ili nepostojeći prilog daje "not_found").
// Rezultati su PODACI, nikad naredbe. Ograničenja znakova su tvrda.
import type { Tool, ToolResult } from '../tools/registry.js';
import type { AttachmentStore } from './store.js';

export const DESCRIBE_MAX_CHARS = 2000;
export const READ_MAX_CHARS = 4000;
export const READ_MAX_ROWS = 50;
export const READ_MAX_PAGES = 3;

// Argument mora biti cijeli broj u dozvoljenom rasponu.
function intArg(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'number' || !Number.isInteger(v)) return null;
  if (v < min || v > max) return null;
  return v;
}

// Sažetak za describe_attachment: najviše DESCRIBE_MAX_CHARS znakova.
function describeText(kind: string, name: string, units: number, summary: unknown): string {
  const s = summary as { pages?: number; firstText?: string; columns?: string[] | null; rows?: number; first5?: string[]; sheets?: { name: string; rows: number; columns: string[] | null; first5: string[] }[] };
  const lines: string[] = [`Prilog: ${name} (${kind})`];
  if (kind === 'pdf') {
    lines.push(`Stranice: ${s.pages ?? units}`);
    if (s.firstText) lines.push(`Početak prve stranice: ${s.firstText}`);
  } else if (kind === 'csv') {
    lines.push(`Redovi: ${s.rows ?? units}`);
    if (s.columns) lines.push(`Kolone: ${s.columns.join(', ')}`);
    if (s.first5?.length) lines.push(`Prvih 5 redova:\n${s.first5.join('\n')}`);
  } else {
    for (const sh of s.sheets ?? []) {
      lines.push(`List "${sh.name}": ${sh.rows} redova`);
      if (sh.columns) lines.push(`Kolone: ${sh.columns.join(', ')}`);
      if (sh.first5.length) lines.push(`Prvih 5 redova:\n${sh.first5.join('\n')}`);
    }
  }
  return lines.join('\n').slice(0, DESCRIBE_MAX_CHARS);
}

// Sastavlja tekst redova/stranica do READ_MAX_CHARS znakova.
function joinBounded(items: { n: number; text: string }[], label: string): { text: string; shown: number } {
  let used = 0;
  const parts: string[] = [];
  for (const it of items) {
    const line = `${label} ${it.n}: ${it.text}`;
    if (used + line.length > READ_MAX_CHARS) break;
    parts.push(line);
    used += line.length + 1;
  }
  return { text: parts.join('\n'), shown: parts.length };
}

export function createAttachmentReadTools(store: AttachmentStore, ownerId: number, log: (line: string) => void): Tool[] {
  const notFound: ToolResult = { ok: false, error: 'not_found' };

  const describe: Tool = {
    name: 'describe_attachment',
    description:
      'Opis priloga: vrsta, broj stranica (PDF), redova (CSV, XLSX), listova, nazivi kolona i prvih 5 redova. ' +
      'Pozovi ovo prvo za tabele, pa koristi read_rows ili read_pages za detalje.',
    parameters: {
      type: 'object',
      properties: { attachment_id: { type: 'integer', description: 'Id priloga' } },
      required: ['attachment_id'],
    },
    readOnly: true,
    requiresConfirmation: false,
    run(args): ToolResult {
      const id = intArg(args.attachment_id, 1, 2_000_000_000);
      if (id === null) return { ok: false, error: 'Argument "attachment_id" mora biti broj.' };
      const info = store.describe(ownerId, id);
      if (!info) return notFound;
      log(`ATTACH describe kind=${info.kind}`);
      return { ok: true, result: { opis: describeText(info.kind, info.name, info.units, info.summary) } };
    },
  };

  const readRows: Tool = {
    name: 'read_rows',
    description:
      'Čita redove priloga (CSV ili list XLSX) od reda "from" do "to", najviše 50 redova i 4000 znakova po pozivu. ' +
      'Za XLSX navedi "sheet" (naziv lista); ako nije naveden, uzima se prvi list.',
    parameters: {
      type: 'object',
      properties: {
        attachment_id: { type: 'integer' },
        sheet: { type: 'string', description: 'Naziv lista (samo XLSX)' },
        from: { type: 'integer', description: 'Prvi red (1 ili više)' },
        to: { type: 'integer', description: 'Zadnji red' },
      },
      required: ['attachment_id', 'from', 'to'],
    },
    readOnly: true,
    requiresConfirmation: false,
    run(args): ToolResult {
      const id = intArg(args.attachment_id, 1, 2_000_000_000);
      const from = intArg(args.from, 1, 10_000_000);
      const to = intArg(args.to, 1, 10_000_000);
      if (id === null || from === null || to === null || to < from) {
        return { ok: false, error: 'Argumenti "attachment_id", "from" i "to" moraju biti cijeli brojevi, a "to" ne smije biti ispred "from".' };
      }
      const info = store.describe(ownerId, id);
      if (!info) return notFound;
      if (info.kind === 'pdf') return { ok: false, error: 'Za PDF koristi read_pages.' };
      const summary = info.summary as { sheets?: { name: string }[] };
      const sheet = info.kind === 'xlsx' ? (typeof args.sheet === 'string' ? args.sheet : (summary.sheets?.[0]?.name ?? '')) : '';
      if (info.kind === 'xlsx' && !summary.sheets?.some((s) => s.name === sheet)) {
        return { ok: false, error: 'Nema lista s tim nazivom u ovom prilogu.' };
      }
      const lastRow = Math.min(to, from + READ_MAX_ROWS - 1);
      const rows = store.readUnits(ownerId, id, sheet, from, lastRow, READ_MAX_ROWS);
      log(`ATTACH read_rows rows=${rows.length}`);
      const { text, shown } = joinBounded(rows, 'red');
      return { ok: true, result: { list: sheet || undefined, redovi: text, prikazano: shown, napomena: lastRow < to ? `Traženo je do reda ${to}; prikazano do ${lastRow}.` : undefined } };
    },
  };

  const readPages: Tool = {
    name: 'read_pages',
    description: 'Čita stranice PDF priloga od stranice "from" do "to" (najviše 3 stranice i 4000 znakova po pozivu).',
    parameters: {
      type: 'object',
      properties: {
        attachment_id: { type: 'integer' },
        from: { type: 'integer', description: 'Prva stranica' },
        to: { type: 'integer', description: 'Zadnja stranica' },
      },
      required: ['attachment_id', 'from', 'to'],
    },
    readOnly: true,
    requiresConfirmation: false,
    run(args): ToolResult {
      const id = intArg(args.attachment_id, 1, 2_000_000_000);
      const from = intArg(args.from, 1, 10_000);
      const to = intArg(args.to, 1, 10_000);
      if (id === null || from === null || to === null || to < from) {
        return { ok: false, error: 'Argumenti "attachment_id", "from" i "to" moraju biti cijeli brojevi, a "to" ne smije biti ispred "from".' };
      }
      const info = store.describe(ownerId, id);
      if (!info) return notFound;
      if (info.kind !== 'pdf') return { ok: false, error: 'Za CSV i XLSX koristi read_rows.' };
      const lastPage = Math.min(to, from + READ_MAX_PAGES - 1);
      const pages = store.readUnits(ownerId, id, '', from, lastPage, READ_MAX_PAGES);
      log(`ATTACH read_pages pages=${pages.length}`);
      const { text, shown } = joinBounded(pages, 'str.');
      return { ok: true, result: { stranice: text, prikazano: shown, napomena: lastPage < to ? `Traženo je do stranice ${to}; prikazano do ${lastPage}.` : undefined } };
    },
  };

  return [describe, readRows, readPages];
}
