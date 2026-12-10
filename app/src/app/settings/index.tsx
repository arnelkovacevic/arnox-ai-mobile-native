// Glavni ekran Postavki, raspored kao na slici 18: zaglavlje (X, naslov, info), kartica za personalizaciju,
// grupa stavki sa ikonama, pa crveni red za odjavu na dnu (sa potvrdom).
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { Row, RoundHeaderButton, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { signOut } from '@/auth/session-flow';

export default function SettingsIndex() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();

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
    toast.show(t('loggedOut'));
    router.replace('/');
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('settings')}
        leftIcon="information-circle-outline"
        onLeft={() => toast.show(`${t('appName')} · 1.0.0 · API v1`)}
        right={<RoundHeaderButton icon="close" label={t('close')} onPress={() => router.back()} />}
      />

      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section>
          <Row
            label={t('navPersonalize')}
            subtitle={t('navPersonalizeSub')}
            icon="options-outline"
            onPress={() => router.push('/settings/personalize')}
            last
          />
        </Section>

        <Section>
          <Row label={t('navProfile')} icon="person-circle-outline" onPress={() => router.push('/settings/profile')} />
          <Row label={t('navGeneral')} icon="settings-outline" onPress={() => router.push('/settings/general')} />
          <Row label={t('navNotifications')} icon="notifications-outline" onPress={() => router.push('/settings/notifications')} />
          <Row label={t('navVoice')} icon="mic-outline" onPress={() => router.push('/settings/voice')} />
          <Row label={t('navSecurity')} icon="shield-checkmark-outline" onPress={() => router.push('/settings/security')} />
          <Row label={t('navServerModel')} icon="server-outline" onPress={() => router.push('/settings/server')} />
          <Row label={t('navConnections')} icon="cloud-outline" onPress={() => router.push('/settings/connections')} />
          <Row label={t('navArchive')} icon="archive-outline" onPress={() => router.push('/settings/archive')} />
          <Row label={t('navRemote')} icon="phone-portrait-outline" onPress={() => router.push('/settings/remote')} last />
        </Section>

        <Section>
          <Row label={t('profileLogout')} icon="log-out-outline" danger onPress={logout} last />
        </Section>
      </ScrollView>
    </View>
  );
}
