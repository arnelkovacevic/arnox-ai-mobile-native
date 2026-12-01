import { clearProfileCache } from '@/profile/use-profile';
// Tok prijave i odjave za aplikaciju: povezuje API, sigurno spremište sesije i podatke o računu.
// Lozinka se koristi samo za jedan zahtjev i nikad se ne čuva.
import { getServerUrl } from '@/storage/settings';
import { deleteToken, loadToken, saveToken } from '@/storage/token';
import { clearAccount, saveAccount, type Account } from '@/storage/account';
import { AuthApiError, login as apiLogin, logout as apiLogout, me as apiMe } from '@/api/auth';

// Prijava: zapamti sesiju i račun. Baca AuthApiError sa kodom (za poruku korisniku).
export async function signIn(email: string, password: string): Promise<Account> {
  const url = getServerUrl();
  if (!url) throw new AuthApiError('bad-url');
  const ok = await apiLogin(url, email.trim().toLowerCase(), password);
  await saveToken(ok.token);
  const account: Account = { id: ok.user.id, email: ok.user.email, isAdmin: ok.user.isAdmin };
  await saveAccount(account);
  return account;
}

// Provjera sačuvane sesije pri startu. Vraća račun ako važi; null ako nema sesije ili je istekla.
export async function restoreSession(): Promise<Account | null> {
  const url = getServerUrl();
  const token = await loadToken().catch(() => null);
  if (!url || !token) return null;
  const user = await apiMe(url, token);
  if (!user) {
    await clearLocal();
    return null;
  }
  const account: Account = { id: user.id, email: user.email, isAdmin: user.isAdmin };
  await saveAccount(account);
  return account;
}

// Odjava: opozovi sesiju na serveru (ako je dostupan), pa obriši lokalno. Lokalna historija se NE briše.
export async function signOut(): Promise<void> {
  const url = getServerUrl();
  const token = await loadToken().catch(() => null);
  if (url && token) {
    try {
      await apiLogout(url, token);
    } catch {
      // Server nije dostupan: lokalna sesija se svejedno briše.
    }
  }
  // Odjava briše i profil iz memorije (slika je vezana za račun).
  clearProfileCache();
  await clearLocal();
}

async function clearLocal(): Promise<void> {
  await deleteToken();
  await clearAccount();
}
