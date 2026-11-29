// Pretvaranje HTML-a u čist tekst i čitanje naslova i rezultata pretrage. Bez vanjskih biblioteka.

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

// Dekodira najčešće entitete (imenovane i numeričke).
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      return String.fromCodePoint(code);
    }
    const named = NAMED[body.toLowerCase()];
    return named ?? match;
  });
}

// Uklanja skripte, stilove i navigaciju, pa vraća tekst po redovima.
export function htmlToText(html: string): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<(head|title|script|style|noscript|nav|header|footer|svg|template|iframe|form|button|select|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  // Neuparen skript ili stil do kraja: ne smije ostati u tekstu.
  s = s.replace(/<(script|style)\b[\s\S]*$/i, ' ');
  s = s.replace(/<\/?(p|div|br|li|tr|h[1-6]|section|article|blockquote|table|ul|ol)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return s
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

// Naslov stranice (<title>), bez oznaka.
export function extractTitle(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return '';
  return decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export interface RawSearchHit {
  href: string;
  title: string;
  snippet: string;
}

// Čita rezultate iz DuckDuckGo HTML stranice. Vraća null ako stranica nema očekivanu strukturu.
export function parseDuckDuckGo(html: string): RawSearchHit[] | null {
  if (!/result__a/.test(html) && !/no[- ]results/i.test(html)) return null;
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const titles: { href: string; title: string }[] = [];
  const snippets: string[] = [];
  for (const [, attrs, inner] of anchors) {
    const cls = /class="([^"]*)"/i.exec(attrs)?.[1] ?? '';
    const text = decodeEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (cls.split(/\s+/).includes('result__a')) {
      const href = /href="([^"]*)"/i.exec(attrs)?.[1] ?? '';
      titles.push({ href: decodeEntities(href), title: text });
    } else if (cls.split(/\s+/).includes('result__snippet')) {
      snippets.push(text);
    }
  }
  return titles.map((t, i) => ({ href: t.href, title: t.title, snippet: snippets[i] ?? '' }));
}
