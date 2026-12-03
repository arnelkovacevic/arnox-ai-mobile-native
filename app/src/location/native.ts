// Pozicija na telefonu (iOS i Android). Dozvola "dok koristim aplikaciju" (nema praćenja u pozadini).
// Jedno očitavanje po zahtjevu. Na webu nema pozicije.
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import type { CalendarAccess } from '@/calendar/native';
import type { PhonePosition } from '@/location/bridge-logic';

function toAccess(status: string): CalendarAccess {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export async function locationAccess(): Promise<CalendarAccess> {
  if (Platform.OS === 'web') return 'denied';
  return toAccess((await Location.getForegroundPermissionsAsync()).status);
}

export async function requestLocationAccess(): Promise<CalendarAccess> {
  if (Platform.OS === 'web') return 'denied';
  return toAccess((await Location.requestForegroundPermissionsAsync()).status);
}

// Jedno očitavanje; null ako ne uspije (npr. servisi isključeni).
export async function readPhonePosition(): Promise<PhonePosition | null> {
  try {
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? null, timestamp: p.timestamp };
  } catch {
    return null;
  }
}
