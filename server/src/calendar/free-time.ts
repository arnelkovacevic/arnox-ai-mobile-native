// Računanje slobodnih termina iz događaja s telefona (čista funkcija, bez spremanja). Vremenska zona Europe/Rome.
export const DEFAULT_TZ = 'Europe/Rome';
export const FREE_SLOTS_MAX = 50;

export interface Interval {
  start: number; // ms
  end: number; // ms
}

// Pomak vremenske zone (ms) za trenutak t: lokalno vrijeme minus UTC.
function tzOffsetMs(t: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(t));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(t / 1000) * 1000;
}

// Lokalno vrijeme u zoni (y, m, d, h, min) pretvoreno u trenutak (ms).
export function zonedToMs(y: number, m: number, d: number, h: number, min: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, h, min);
  return guess - tzOffsetMs(guess, tz);
}

// ISO zapis s offsetom zone, npr. 2026-12-01T10:00:00+01:00.
export function isoInZone(ms: number, tz: string = DEFAULT_TZ): string {
  const off = tzOffsetMs(ms, tz);
  const local = new Date(ms + off);
  const pad = (n: number) => String(n).padStart(2, '0');
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off) / 60000;
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// Spajanje preklapajućih intervala zauzetosti.
export function mergeBusy(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ ...iv });
  }
  return out;
}

// Slobodni termini duži od `minutes` unutar radnog vremena (start/end su "HH:MM" u zoni), u rasponu [from, to].
export function findFreeSlots(
  busy: Interval[],
  from: number,
  to: number,
  minutes: number,
  workStart: string,
  workEnd: string,
  tz: string = DEFAULT_TZ
): Interval[] {
  const [sh, sm] = workStart.split(':').map(Number);
  const [eh, em] = workEnd.split(':').map(Number);
  const merged = mergeBusy(busy);
  const slots: Interval[] = [];
  const dayStart = new Date(from + tzOffsetMs(from, tz));
  // Prolazak po danima u zoni, od dana početka do dana kraja raspona.
  for (let day = Date.UTC(dayStart.getUTCFullYear(), dayStart.getUTCMonth(), dayStart.getUTCDate()); day <= to; day += 86400000) {
    const d = new Date(day);
    const winStart = Math.max(zonedToMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), sh, sm, tz), from);
    const winEnd = Math.min(zonedToMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), eh, em, tz), to);
    let cursor = winStart;
    for (const b of merged) {
      if (b.end <= cursor) continue;
      if (b.start >= winEnd) break;
      if (b.start - cursor >= minutes * 60000) slots.push({ start: cursor, end: b.start });
      cursor = Math.max(cursor, b.end);
      if (slots.length >= FREE_SLOTS_MAX) return slots;
    }
    if (winEnd - cursor >= minutes * 60000) slots.push({ start: cursor, end: winEnd });
    if (slots.length >= FREE_SLOTS_MAX) return slots;
  }
  return slots;
}
