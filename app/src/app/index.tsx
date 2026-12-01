// Početni ekran: uvod (staklena kartica, naslovi, pilula "Počni"). "Počni" provjerava sesiju:
// ako važi, ulazi u chat; ako ne, otvara modal za prijavu.
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AnimatedIntro } from '@/components/animated-intro';
import { LoginSheet } from '@/components/login-sheet';
import { useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { useI18n } from '@/i18n';
import { getServerUrl } from '@/storage/settings';
import { restoreSession } from '@/auth/session-flow';
import { AuthApiError } from '@/api/auth';
import { authErrorKey } from '@/chat/auth-state';

export default function IntroScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { t } = useI18n();
  const [loginOpen, setLoginOpen] = useState(false);
  // Novi ključ pri svakom otvaranju: forma prijave kreće čista (bez lozinke iz prethodnog puta).
  const [loginKey, setLoginKey] = useState(0);
  const [checking, setChecking] = useState(false);

  const start = async () => {
    if (checking) return;
    if (!getServerUrl()) {
      toast.show(t('loginNoServer'), 'error');
      return;
    }
    setChecking(true);
    // Spinner ostaje dok se ne uđe u aplikaciju (ekran se zamijeni), pa se ne vraća tekst "Počni" u međuvremenu.
    let navigating = false;
    try {
      const account = await restoreSession();
      if (account) {
        navigating = true;
        router.replace('/new');
        return;
      }
      setLoginKey((k) => k + 1);
      setLoginOpen(true);
    } catch (err) {
      const code = err instanceof AuthApiError ? err.code : 'server';
      toast.show(t(authErrorKey(code)), 'error');
    } finally {
      if (!navigating) setChecking(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AnimatedIntro onStart={start} busy={checking} />
      <LoginSheet key={loginKey} visible={loginOpen} onClose={() => setLoginOpen(false)} onSuccess={() => router.replace('/new')} />
    </View>
  );
}
