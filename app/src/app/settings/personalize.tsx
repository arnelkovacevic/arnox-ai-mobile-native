// Ekran "Personalizza" (kao u screenshotu): alati, memorija, ton i konektori. Konektori su
// pripremljeni, ali još nisu aktivni (dolaze u kasnijim fazama).
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';

export default function PersonalizeSettings() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { t } = useI18n();

  // Konektori: naziv, ikona. Trenutno svi "Uskoro".
  const connectors: { key: 'connEmail' | 'connCalendar' | 'connContacts' | 'connReminders' | 'connPasswords' | 'connLocation'; icon: 'mail-outline' | 'calendar-outline' | 'people-outline' | 'alarm-outline' | 'key-outline' | 'location-outline' }[] = [
    { key: 'connEmail', icon: 'mail-outline' },
    { key: 'connCalendar', icon: 'calendar-outline' },
    { key: 'connContacts', icon: 'people-outline' },
    { key: 'connReminders', icon: 'alarm-outline' },
    { key: 'connPasswords', icon: 'key-outline' },
    { key: 'connLocation', icon: 'location-outline' },
  ];

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navPersonalize')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section>
          <Row label={t('personalizeTools')} icon="construct-outline" value={t('connectSoon')} disabled />
          <Row label={t('personalizeMemory')} icon="book-outline" disabled />
          <Row label={t('personalizeTone')} icon="happy-outline" value={t('toneDefault')} disabled last />
        </Section>

        <Section footer={t('connectHint')}>
          {connectors.map((c, index) => (
            <Row
              key={c.key}
              label={t(c.key)}
              icon={c.icon}
              value={t('connectSoon')}
              disabled
              last={index === connectors.length - 1}
            />
          ))}
        </Section>
      </ScrollView>
    </View>
  );
}
