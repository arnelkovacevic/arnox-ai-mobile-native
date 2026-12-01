// Podjela priloga na dijelove sa oznakom mjesta (stranica ili red). Čista logika, testira se.
import { normalizeText } from './extract.js';

export const CHUNK_CHARS = 800;
export const CHUNK_OVERLAP = 100;

export interface Chunk {
  // "str. 3" za PDF, "red 12" ili "redovi 12–14" za CSV.
  locator: string;
  text: string;
}

// PDF: po stranici, klizni prozor od 800 znakova sa preklapanjem 100.
export function chunkPages(pages: string[]): Chunk[] {
  const out: Chunk[] = [];
  const step = CHUNK_CHARS - CHUNK_OVERLAP;
  pages.forEach((text, i) => {
    if (text.length === 0) return;
    for (let start = 0; ; start += step) {
      out.push({ locator: `str. ${i + 1}`, text: text.slice(start, start + CHUNK_CHARS) });
      if (start + CHUNK_CHARS >= text.length) break;
    }
  });
  return out;
}

// CSV: redovi se spajaju do ~800 znakova; sljedeći dio počinje posljednjim redom prethodnog (preklapanje).
export function chunkRows(header: string[] | null, rows: string[][], firstLine: number): Chunk[] {
  const lines = rows.map((r, i) => {
    const cells = r.map((v) => normalizeText(v));
    const body = header
      ? cells.map((v, j) => `${header[j] ?? `kolona ${j + 1}`}: ${v}`).join('; ')
      : cells.join(' | ');
    return { line: firstLine + i, text: `red ${firstLine + i}: ${body}` };
  });
  const out: Chunk[] = [];
  let i = 0;
  while (i < lines.length) {
    let len = 0;
    let j = i;
    while (j < lines.length && (j === i || len + lines[j].text.length + 1 <= CHUNK_CHARS)) {
      len += lines[j].text.length + 1;
      j++;
    }
    const group = lines.slice(i, j);
    const first = group[0].line;
    const last = group[group.length - 1].line;
    out.push({
      locator: first === last ? `red ${first}` : `redovi ${first}–${last}`,
      text: group.map((g) => g.text).join('\n'),
    });
    if (j >= lines.length) break;
    i = Math.max(i + 1, j - 1);
  }
  return out;
}

// XLSX: dijelovi jednog lista; oznaka sadrži naziv lista (npr. "Plan: red 12").
export function chunkSheet(sheet: string, header: string[] | null, rows: string[][], lineNumbers: number[]): Chunk[] {
  const lines = rows.map((r, i) => {
    // Prazne ćelije se preskaču (inače tekst puni "; : ; :" umjesto sadržaja).
    const body = header
      ? r.map((v, j) => (v === '' ? null : `${header[j] ?? `kolona ${j + 1}`}: ${v}`)).filter((x) => x !== null).join('; ')
      : r.filter((v) => v !== '').join(' | ');
    return { line: lineNumbers[i], text: `red ${lineNumbers[i]}: ${body}` };
  });
  const out: Chunk[] = [];
  let i = 0;
  while (i < lines.length) {
    let len = 0;
    let j = i;
    while (j < lines.length && (j === i || len + lines[j].text.length + 1 <= CHUNK_CHARS)) {
      len += lines[j].text.length + 1;
      j++;
    }
    const group = lines.slice(i, j);
    const first = group[0].line;
    const last = group[group.length - 1].line;
    out.push({
      locator: `${sheet}: ${first === last ? `red ${first}` : `redovi ${first}–${last}`}`,
      text: group.map((g) => g.text).join('\n'),
    });
    if (j >= lines.length) break;
    i = Math.max(i + 1, j - 1);
  }
  return out;
}
