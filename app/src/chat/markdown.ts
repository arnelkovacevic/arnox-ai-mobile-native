// Čist parser osnovnog markdowna: naslovi (#), paragrafi, liste (- / * / 1.), citati (>), tabele (| a | b |),
// inline `kod` i blokovi ```kod```.
// Nepotpun blok koda (dok stiže odgovor) tretira se kao kod do kraja teksta.
// Nepotpuna tabela (još nema reda sa crticama) ostaje paragraf dok stiže odgovor.

export type Align = 'left' | 'center' | 'right';

export type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  // align je null kad model nije naveo poravnanje (--- bez dvotačke); renderer tada centrira.
  | { kind: 'table'; align: (Align | null)[]; header: string[]; rows: string[][] }
  | { kind: 'code'; lang: string; code: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*(#{1,3})\s+(.*?)\s*#*\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
// Red-separator tabele: | --- | :---: | ---: |  (bar jedna crtica po ćeliji; cijev se provjerava u parseru)
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

// Razbija red tabele na ćelije; vodeća i završna cijev se odbacuju.
export function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((cell) => cell.trim());
}

// Poravnanje iz reda sa crticama; null ako nema dvotačke (nije navedeno).
function alignOf(sepCell: string): Align | null {
  const left = sepCell.startsWith(':');
  const right = sepCell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return null;
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ kind: 'list', ordered: list.ordered, items: list.items });
      list = null;
    }
  };
  const flushQuote = () => {
    if (quote) {
      blocks.push({ kind: 'quote', text: quote.join(' ') });
      quote = null;
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*```\s*([\w+-.]*)\s*$/.exec(line);
    if (fence) {
      flushAll();
      const codeLines: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (/^\s*```\s*$/.test(lines[j])) break;
        codeLines.push(lines[j]);
      }
      blocks.push({ kind: 'code', lang: fence[1] ?? '', code: codeLines.join('\n') });
      i = j; // preskoči zatvarajući red (ili kraj teksta)
      continue;
    }

    // Tabela: red sa cijevima, a odmah ispod red-separator.
    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && TABLE_SEP.test(lines[i + 1])) {
      flushAll();
      const header = splitTableRow(line);
      const seps = splitTableRow(lines[i + 1]);
      const align = header.map((_, c) => alignOf(seps[c] ?? ''));
      const rows: string[][] = [];
      let j = i + 2;
      for (; j < lines.length; j++) {
        const row = lines[j];
        if (row.trim() === '' || !row.includes('|')) break;
        const cells = splitTableRow(row);
        // Red se dopunjava na broj kolona zaglavlja, pa tabela ostaje pravougaona.
        rows.push(header.map((_, c) => cells[c] ?? ''));
      }
      blocks.push({ kind: 'table', align, header, rows });
      i = j - 1;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushAll();
      const level = heading[1].length as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text: heading[2] });
      continue;
    }

    const quoteLine = QUOTE.exec(line);
    if (quoteLine) {
      flushParagraph();
      flushList();
      if (!quote) quote = [];
      quote.push(quoteLine[1].trim());
      continue;
    }
    flushQuote();

    const bullet = BULLET.exec(line);
    const ordered = ORDERED.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      const text = (bullet?.[1] ?? ordered?.[1] ?? '').trim();
      if (!list || list.ordered !== isOrdered) {
        flushList();
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push(text);
      continue;
    }

    if (line.trim() === '') {
      flushAll();
      continue;
    }

    flushList();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}

// Dijeli tekst na segmente: obični tekst i `inline kod`.
export function splitInline(text: string): { code: boolean; text: string }[] {
  const out: { code: boolean; text: string }[] = [];
  const re = /`([^`\n]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ code: false, text: text.slice(last, m.index) });
    out.push({ code: true, text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ code: false, text: text.slice(last) });
  return out;
}

export interface InlineSeg {
  code: boolean;
  bold: boolean;
  italic: boolean;
  text: string;
}

// Kod (`...`) se izdvaja prvo. U ostatku: **podebljano** ili __podebljano__, pa *kurziv*.
export function splitInlineStyled(text: string): InlineSeg[] {
  const out: InlineSeg[] = [];
  for (const seg of splitInline(text)) {
    if (seg.code) {
      out.push({ code: true, bold: false, italic: false, text: seg.text });
      continue;
    }
    const re = /\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|\*([^*\n]+?)\*/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(seg.text)) !== null) {
      if (m.index > last) out.push({ code: false, bold: false, italic: false, text: seg.text.slice(last, m.index) });
      if (m[1] !== undefined || m[2] !== undefined) {
        out.push({ code: false, bold: true, italic: false, text: m[1] ?? m[2] });
      } else {
        out.push({ code: false, bold: false, italic: true, text: m[3] });
      }
      last = m.index + m[0].length;
    }
    if (last < seg.text.length) out.push({ code: false, bold: false, italic: false, text: seg.text.slice(last) });
  }
  return out;
}
