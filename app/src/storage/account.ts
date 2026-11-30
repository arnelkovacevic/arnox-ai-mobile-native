// Podaci o prijavljenom računu (e-mail i uloga) za prikaz u profilu. Lozinka se NIKAD ne čuva.
import * as SecureStore from 'expo-secure-store';
import { tokenBackend } from './token';

const KEY = 'arnoxai_mob_account';
const WEB_KEY = 'arnoxai-mob:dev-account';

export interface Account {
  email: string;
  isAdmin: boolean;
}

export async function saveAccount(account: Account): Promise<void> {
  const raw = JSON.stringify(account);
  if (tokenBackend === 'secure-store') {
    await SecureStore.setItemAsync(KEY, raw);
  } else {
    window.localStorage.setItem(WEB_KEY, raw);
  }
}

export async function loadAccount(): Promise<Account | null> {
  const raw = tokenBackend === 'secure-store' ? await SecureStore.getItemAsync(KEY) : window.localStorage.getItem(WEB_KEY);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { email?: unknown; isAdmin?: unknown };
    return typeof v.email === 'string' ? { email: v.email, isAdmin: v.isAdmin === true } : null;
  } catch {
    return null;
  }
}

export async function clearAccount(): Promise<void> {
  if (tokenBackend === 'secure-store') {
    await SecureStore.deleteItemAsync(KEY);
  } else {
    window.localStorage.removeItem(WEB_KEY);
  }
}
