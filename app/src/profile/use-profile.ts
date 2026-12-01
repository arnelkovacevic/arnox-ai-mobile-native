// Profil korisnika: čita se sa servera (ime, nadimak, slika, jezik), a ne iz lokalne baze.
// Osvježava se odmah nakon izmjene (profile-store). Slika se drži u memoriji po ID-ju korisnika.
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAvatarDataUri, fetchProfile, type ServerProfile } from '@/api/profile';
import { useI18n } from '@/i18n';
import { serverLanguageApplies } from '@/i18n/device-language';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { subscribeProfile, getProfileVersion } from '@/profile/profile-store';

export interface ProfileState {
  profile: ServerProfile | null;
  avatarUri: string | null;
  loading: boolean;
  reload: () => Promise<void>;
}

// Keš slike po ID-ju korisnika (u memoriji, bez upisa na disk).
const avatarCache = new Map<string, string | null>();

export function clearProfileCache(): void {
  avatarCache.clear();
}

export function useProfile(): ProfileState {
  const [profile, setProfile] = useState<ServerProfile | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(getProfileVersion());
  const { lang, setLanguage } = useI18n();

  const load = useCallback(async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) {
      setProfile(null);
      setAvatarUri(null);
      setLoading(false);
      return;
    }
    try {
      // Slika se traži odmah, paralelno sa profilom (ranije je čekala da se profil učita).
      const avatarRequest = fetchAvatarDataUri(url, token).catch(() => null);
      const p = await fetchProfile(url, token);
      setProfile(p);
      // Ključ keša je ID korisnika (ne e-mail), pa slika jednog računa nikad ne ide drugom.
      const key = `avatar:${p.id}`;
      if (!p.hasAvatar) {
        avatarCache.delete(key);
        setAvatarUri(null);
      } else {
        // Neuspjela slika se ne kešira (sljedeće učitavanje je ponovo pokušava).
        let uri = avatarCache.get(key) ?? null;
        if (uri === null) {
          uri = await avatarRequest;
          if (uri !== null) avatarCache.set(key, uri);
        }
        setAvatarUri(uri);
      }
    } catch {
      // Bez veze ili bez sesije: prikaz ostaje prazan (ne prikazuje se tuđi profil).
      setProfile(null);
      setAvatarUri(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Učitavanje se pokreće nakon iscrtavanja (ne sinhrono u efektu), pa se stanje mijenja tek kad stigne odgovor.
  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load, version]);

  // Izmjena profila na bilo kom mjestu osvježava prikaz (sidebar, profil, podešavanja).
  useEffect(() => subscribeProfile(() => setVersion(getProfileVersion())), []);

  // Jezik korisnika sa servera primjenjuje se kad se profil učita ili kad se promijeni na serveru.
  // Lokalni izbor jezika (npr. u podešavanjima) se ne vraća unazad dok se profil ne promijeni.
  const appliedLanguage = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || appliedLanguage.current === profile.language) return;
    appliedLanguage.current = profile.language;
    // Bez ručnog izbora korisnika važi jezik telefona (vidi i18n); zadani jezik sa servera se ne primjenjuje.
    if (!serverLanguageApplies(profile.languageChosen)) return;
    if (profile.language !== lang) setLanguage(profile.language as 'bs' | 'en' | 'it' | 'de');
  }, [profile, lang, setLanguage]);

  const reload = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);

  return { profile, avatarUri, loading, reload };
}
