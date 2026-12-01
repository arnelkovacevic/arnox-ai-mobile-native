// Automatski naslov razgovora iz prve poruke korisnika (čista logika, testira se u Jestu).
// Pravila: prve 4 riječi, najviše 40 znakova (sa "…" na kraju ako je skraćeno), bez markdown znakova,
// poruke koje počinju kodom ili URL-om preskaču te riječi.

const MAX_CHARS = 40;
const MAX_WORDS = 4;
const ELLIPSIS = '…';

// Riječ je kod ili URL: backtick, sintaksni znakovi, ili adresa.
function isCodeOrUrl(raw: string): boolean {
  if (/^(https?:\/\/|www\.)/i.test(raw)) return true;
  if (raw.includes('`')) return true;
  if (/[{}()[\];=<>\\]/.test(raw)) return true;
  if (/^\$/.test(raw)) return true;
  return false;
}

// Uklanja markdown znakove sa riječi.
function stripMarkdown(raw: string): string {
  // Token koji je samo oznaka liste ili naslova (npr. "-", "#") se izbacuje.
  if (/^[-*#>+]+$/.test(raw)) return '';
  return raw.replace(/[*#`_~>"'«»„“”]/g, '').trim();
}

// Naslov iz teksta poruke, ili null ako se ne može izvući ništa smisleno.
export function autoTitleFrom(text: string): string | null {
  // Riječi iz teksta (novi redovi i višak razmaka su nestali), pa preskakanje koda na početku.
  const raw = text.split(/\s+/).filter((t) => t.length > 0);
  let start = 0;
  while (start < raw.length && isCodeOrUrl(raw[start])) start++;
  const words = raw
    .slice(start)
    .map(stripMarkdown)
    .filter((w) => w.length > 0);
  if (words.length === 0) return null;

  // Prve četiri riječi; ako ih ima više, na kraju ide "…".
  const firstWords = words.slice(0, MAX_WORDS);
  let title = firstWords.join(' ');
  let truncated = words.length > MAX_WORDS;

  if (title.length > MAX_CHARS - ELLIPSIS.length || truncated) {
    // Skrati na zadnjoj cijeloj riječi, tako da sa "…" stane u MAX_CHARS.
    let acc = '';
    for (const w of firstWords) {
      const cand = acc ? `${acc} ${w}` : w;
      if (cand.length > MAX_CHARS - ELLIPSIS.length) break;
      acc = cand;
    }
    // Jedna jedina riječ duža od granice se seče po znakovima.
    if (acc.length === 0) acc = firstWords[0].slice(0, MAX_CHARS - ELLIPSIS.length);
    title = acc;
    truncated = true;
  }

  return truncated ? `${title}${ELLIPSIS}` : title;
}
