// Početni ekran: uvod (staklena kartica, naslovi, pilula "Počni"). "Počni" redom provjerava: adresu servera
// (ako nije spremljena, pita i otvara unos), zatim sesiju. Ako sesija važi, ulazi u chat; ako ne, otvara prijavu.
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AnimatedIntro } from '@/components/animated-intro';
import { LoginSheet } from '@/components/login-sheet';
import { ServerSetupSheet, type SetupMode } from '@/components/server-setup-sheet';
import { useDialog, useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { useI18n, type TKey } from '@/i18n';
import { getServerUrl } from '@/storage/settings';
import { restoreSession } from '@/auth/session-flow';
import { AuthApiError } from '@/api/auth';
import { authErrorKey } from '@/chat/auth-state';
import { nextStartupStep } from '@/startup/startup-flow';

export default function IntroScreen() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { colors } = useTheme();
  const { t } = useI18n();
  const [loginOpen, setLoginOpen] = useState(false);
  // Novi ključ pri svakom otvaranju: forma prijave kreće čista (bez lozinke iz prethodnog puta).
  const [loginKey, setLoginKey] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);
  // Režim unosa: kod (DA) ili ručna adresa (NE).
  const [setupMode, setSetupMode] = useState<SetupMode>('code');
  // Ključ pri svakom otvaranju: forma povezivanja kreće čista.
  const [setupKey, setSetupKey] = useState(0);
  // Poruka za login ekran kad server ne odgovara (s dugmetom za promjenu adrese).
  const [serverIssue, setServerIssue] = useState<TKey | null>(null);
  const [checking, setChecking] = useState(false);

  // Korak 3: sesija. Ako važi, ulazi u chat; inače prijava. Greška mreže se pokazuje na prijavi.
  const continueFromServer = async () => {
    setChecking(true);
    // Spinner ostaje dok se ne uđe u aplikaciju (ekran se zamijeni), pa se ne vraća tekst "Počni" u međuvremenu.
    let navigating = false;
    try {
      const account = await restoreSession();
      const step = nextStartupStep({ serverSaved: true, sessionValid: account !== null });
      if (step === 'chat') {
        navigating = true;
        router.replace('/new');
        return;
      }
      setServerIssue(null);
      setLoginKey((k) => k + 1);
      setLoginOpen(true);
    } catch (err) {
      const code = err instanceof AuthApiError ? err.code : 'server';
      if (code === 'network' || code === 'timeout') {
        setServerIssue(code === 'timeout' ? 'srvTimeout' : 'srvUnreachable');
        setLoginKey((k) => k + 1);
        setLoginOpen(true);
      } else {
        toast.show(t(authErrorKey(code)), 'error');
      }
    } finally {
      if (!navigating) setChecking(false);
    }
  };

  // Korak 1: bez adrese servera pita se imate li kod. DA otvara unos koda, NE ručnu adresu (rezervni put).
  const start = async () => {
    if (checking) return;
    if (!getServerUrl()) {
      const yes = await dialog.confirm({
        title: t('srvAskTitle'),
        message: t('srvAskMessage'),
        confirmText: t('srvAskYes'),
        cancelText: t('srvAskNo'),
      });
      setSetupMode(yes ? 'code' : 'address');
      setSetupKey((k) => k + 1);
      setSetupOpen(true);
      return;
    }
    await continueFromServer();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AnimatedIntro onStart={start} busy={checking} />
      <LoginSheet
        key={`login-form-${loginKey}`}
        visible={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => router.replace('/new')}
        serverIssue={serverIssue}
        onChangeServer={() => {
          setLoginOpen(false);
          setSetupMode('code');
          setSetupKey((k) => k + 1);
          setSetupOpen(true);
        }}
      />
      <ServerSetupSheet
        key={`server-setup-${setupKey}`}
        visible={setupOpen}
        mode={setupMode}
        onClose={() => setSetupOpen(false)}
        onSaved={() => {
          setSetupOpen(false);
          void continueFromServer();
        }}
      />
    </View>
  );
}
