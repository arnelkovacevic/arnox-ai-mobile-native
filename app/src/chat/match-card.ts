// Podaci za karticu rezultata utakmice (blok ```match, JSON). Neispravan blok se ne prikazuje kao kartica.
export interface MatchData {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  date: string | null;
  competition: string | null;
  round: string | null;
  scorers: string[];
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

export function parseMatch(raw: string): MatchData | null {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return null;
  return matchFromObject(obj as Record<string, unknown>);
}

// Stavka liste utakmica (blok ```matches, JSON niz). Status je opcionalan (npr. "Kraj").
export interface MatchListItem {
  match: MatchData;
  status: string | null;
}

// Niz utakmica: neispravne stavke se preskaču; ako nema nijedne ispravne, vraća null.
export function parseMatchList(raw: string): MatchListItem[] | null {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(obj)) return null;
  const items: MatchListItem[] = [];
  for (const entry of obj) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const o = entry as Record<string, unknown>;
    const match = matchFromObject(o);
    if (match) items.push({ match, status: str(o.status) });
  }
  return items.length > 0 ? items : null;
}

// Skraćenica tima za značku (npr. "SK Slovan Bratislava" → "SLO"). Uobičajeni prefiksi kluba se preskaču.
const CLUB_WORDS = new Set(['fc', 'sk', 'ac', 'as', 'cf', 'sc', 'us', 'nk', 'fk', 'ss', 'afc', 'rb', 'bsc']);
export function teamInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const main = words.find((w) => !CLUB_WORDS.has(w.toLowerCase())) ?? words[0] ?? '';
  return main.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase();
}

function matchFromObject(o: Record<string, unknown>): MatchData | null {
  const home = str(o.home);
  const away = str(o.away);
  const homeScore = int(o.home_score);
  const awayScore = int(o.away_score);
  if (!home || !away || homeScore === null || awayScore === null) return null;
  const scorers = Array.isArray(o.scorers) ? o.scorers.map(str).filter((s): s is string => s !== null) : [];
  return {
    home,
    away,
    homeScore,
    awayScore,
    date: str(o.date),
    competition: str(o.competition),
    round: str(o.round),
    scorers,
  };
}

// Tim koji je pobijedio, ili null (neriješeno).
export function winnerOf(m: MatchData): string | null {
  if (m.homeScore === m.awayScore) return null;
  return m.homeScore > m.awayScore ? m.home : m.away;
}
