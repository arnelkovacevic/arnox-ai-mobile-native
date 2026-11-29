// Glavni ekran Postavki, raspored kao u screenshotu "Impostazioni": red servera s avatarom,
// kartica za personalizaciju, pa grupa stavki (Opće, Obavještenja, Glas, Zaštita, Server, Daljinski).
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getFullName, getNickname, getServerUrl } from '@/storage/settings';
import { useI18n } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, RoundHeaderButton, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';

export default function SettingsIndex() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const serverUrl = getServerUrl();

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('settings')}
        leftIcon="close"
        onLeft={() => router.back()}
        right={
          <RoundHeaderButton
            icon="information-circle-outline"
            label={t('appName')}
            onPress={() => toast.show(`${t('appName')} · 1.0.0 · API v1`)}
          />
        }
      />

      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section>
          <Row
            label={t('navProfile')}
            icon="person-circle-outline"
            value={getFullName() || getNickname() || t('profileEmpty')}
            onPress={() => router.push('/settings/profile')}
          />
        </Section>

        <Section>
          <Row
            label={t('serverRow')}
            icon="person-circle-outline"
            value={serverUrl ?? t('serverNotSet')}
            onPress={() => router.push('/settings/server')}
          />
          <Row label={t('serverAdd')} icon="add-circle-outline" value={t('connectSoon')} disabled last />
        </Section>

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
          <Row label={t('navGeneral')} icon="settings-outline" onPress={() => router.push('/settings/general')} />
          <Row
            label={t('navNotifications')}
            icon="notifications-outline"
            onPress={() => router.push('/settings/notifications')}
          />
          <Row label={t('navVoice')} icon="mic-outline" onPress={() => router.push('/settings/voice')} />
          <Row label={t('navSecurity')} icon="shield-checkmark-outline" onPress={() => router.push('/settings/security')} />
          <Row label={t('navServerModel')} icon="server-outline" onPress={() => router.push('/settings/server')} />
          <Row
            label={t('navRemote')}
            icon="phone-portrait-outline"
            onPress={() => router.push('/settings/remote')}
            last
          />
        </Section>
      </ScrollView>
    </View>
  );
}
