// Haptika (samo native). Na webu se ništa ne dešava.
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Kratka vibracija kad korisnik zaustavi odgovor.
export function hapticStop(): void {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

// Potvrda kad je odgovor završen.
export function hapticDone(): void {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
