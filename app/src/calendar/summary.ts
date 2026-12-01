// Ključ sažetka kalendara (čitanje i pisanje). Režim "Nikad" znači isključeno za taj smjer.
// Koristi ga Personalizuj ekran i meni "+" (konektori), da oba prikazuju isto.
import type { TKey } from '@/i18n';
import type { CalendarMode } from '@/api/calendar';

export function calendarSummaryKey(read: CalendarMode, write: CalendarMode): TKey {
  const r = read !== 'never';
  const w = write !== 'never';
  if (r && w) return 'calSummaryBoth';
  if (r) return 'calSummaryRead';
  if (w) return 'calSummaryWrite';
  return 'calSummaryOff';
}
