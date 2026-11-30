// Sesija prijavljenog korisnika (token sesije, ne SERVER_TOKEN). Na iOS/Androidu u expo-secure-store;
// na webu u localStorage SAMO za razvoj (ograničenje: nije sigurno spremište kao na telefonu).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { chooseTokenBackend } from './backend';

const TOKEN_KEY = 'arnoxai_mob_session';
const WEB_KEY = 'arnoxai-mob:dev-session';

export const tokenBackend = chooseTokenBackend(Platform.OS);

export async function saveToken(token: string): Promise<void> {
  if (tokenBackend === 'secure-store') {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    window.localStorage.setItem(WEB_KEY, token);
  }
}

// Vraća token sesije ili null (nema prijave).
export async function loadToken(): Promise<string | null> {
  if (tokenBackend === 'secure-store') {
    return SecureStore.getItemAsync(TOKEN_KEY);
  }
  return window.localStorage.getItem(WEB_KEY);
}

export async function deleteToken(): Promise<void> {
  if (tokenBackend === 'secure-store') {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } else {
    window.localStorage.removeItem(WEB_KEY);
  }
}
