// Zaštita: stanje prijave (sesije) i odjava. Sesija se nikad ne prikazuje, samo status.
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { loadToken } from '@/storage/token';
import { signOut } from '@/auth/session-flow';

export default function SecuritySettings() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    loadToken()
      .then((value) => setSignedIn(value !== null && value !== ''))
      .catch(() => setSignedIn(false));
  }, []);

  const logout = async () => {
    const ok = await dialog.confirm({
      title: t('profileLogoutTitle'),
      message: t('profileLogoutBody'),
      confirmText: t('profileLogout'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    await signOut();
    setSignedIn(false);
    toast.show(t('loggedOut'));
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navSecurity')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={t('securityHint')}>
          <Row label={t('signInStatus')} value={signedIn ? t('signedIn') : t('signedOut')} disabled last={!signedIn} />
          {signedIn ? <Row label={t('profileLogout')} danger onPress={logout} last /> : null}
        </Section>
      </ScrollView>
    </View>
  );
}
