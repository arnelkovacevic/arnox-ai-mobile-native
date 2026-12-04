// Haptika (samo native). Na webu se ništa ne dešava. Sve poziva prekidač "Haptički odgovor" u Generalnim
// postavkama (flag "haptics", zadano uključen): kad je isključen, nijedna vibracija se ne šalje.
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { getFlag } from '@/storage/settings';

function hapticsOn(): boolean {
  return Platform.OS !== 'web' && getFlag('haptics', true);
}

// Kratka vibracija kad korisnik zaustavi odgovor.
export function hapticStop(): void {
  if (!hapticsOn()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

// Potvrda kad je odgovor završen.
export function hapticDone(): void {
  if (!hapticsOn()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

// Vibracija kad prevlačenje otvori ili zatvori bočni meni (srednja, da se osjeti).
export function hapticSwipe(): void {
  if (!hapticsOn()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
}
