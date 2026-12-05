// Zauzeće na ekranu Sistem i motor: boje po opsezima (fiksne, ne prate temu) i decimalni prikaz.
export const USAGE_OK = '#30D158'; // 0 do 79 %
export const USAGE_WARN = '#FF9F0A'; // 80 do 94 %
export const USAGE_DANGER = '#FF453A'; // 95 do 100 %
export const CPU_PURPLE = '#8E5CF6'; // procesor: fiksna ljubičasta

// Boja za zauzeće u procentima (zaokruženim, kao što se prikazuje).
export function usageColor(percent: number): string {
  if (percent >= 95) return USAGE_DANGER;
  if (percent >= 80) return USAGE_WARN;
  return USAGE_OK;
}

// Procenat zaokružen na cijeli broj; bez ukupnog kapaciteta je 0.
export function percentOf(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((used / total) * 100);
}

// Vrijednost u jedinici sa jednom decimalom (npr. 12.8). RAM je u GiB (1024), disk u GB (1000), kao na Mac-u.
export function gbValue(bytes: number, base: 1024 | 1000): string {
  return (bytes / base ** 3).toFixed(1);
}
