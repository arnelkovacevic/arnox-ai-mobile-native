// Čist parser osnovnog markdowna: paragrafi, liste (- / * / 1.), inline `kod` i blokovi ```kod```.
// Nepotpun blok koda (dok stiže odgovor) tretira se kao kod do kraja teksta.

export type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'code'; lang: string; code: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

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

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*```\s*([\w+-.]*)\s*$/.exec(line);
    if (fence) {
      flushParagraph();
      flushList();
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
      flushParagraph();
      flushList();
      continue;
    }

    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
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
