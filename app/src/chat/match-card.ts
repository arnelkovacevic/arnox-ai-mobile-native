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
  const o = obj as Record<string, unknown>;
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
