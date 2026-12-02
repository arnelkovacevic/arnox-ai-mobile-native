// Ekran "Personalizza" (kao u screenshotu): alati, memorija, ton i konektori. Konektori su
// pripremljeni, ali još nisu aktivni (dolaze u kasnijim fazama).
import { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n, type TKey } from '@/i18n';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getCalendarState } from '@/api/calendar';
import { getRemindersState } from '@/api/reminders';
import { calendarSummaryKey } from '@/calendar/summary';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';

export default function PersonalizeSettings() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { t } = useI18n();

  // Sažetak postavki kalendara (čitanje i pisanje), sa servera. Na webu se ne prikazuje.
  const [calSummary, setCalSummary] = useState<TKey>('calSummaryOff');
  const [remSummary, setRemSummary] = useState<TKey>('calSummaryOff');
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      void (async () => {
        const url = getServerUrl();
        const token = await loadToken().catch(() => null);
        if (!url || !token) return;
        try {
          const st = await getCalendarState(url, token);
          setCalSummary(calendarSummaryKey(st.settings.read_mode, st.settings.write_mode));
        } catch {
          // Bez veze ostaje zadnji prikaz.
        }
        try {
          const rem = await getRemindersState(url, token);
          setRemSummary(calendarSummaryKey(rem.read_mode, rem.write_mode));
        } catch {
          // Bez veze ostaje zadnji prikaz.
        }
      })();
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Konektori: naziv, ikona. Trenutno svi "Uskoro". Kalendar i Promemorija su "Na ovom uređaju".
  const connectors: { key: 'connEmail' | 'connContacts' | 'connPasswords' | 'connLocation'; icon: 'mail-outline' | 'people-outline' | 'key-outline' | 'location-outline' }[] = [
    { key: 'connEmail', icon: 'mail-outline' },
    { key: 'connContacts', icon: 'people-outline' },
    { key: 'connPasswords', icon: 'key-outline' },
    { key: 'connLocation', icon: 'location-outline' },
  ];

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navPersonalize')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section>
          <Row label={t('personalizeTools')} icon="construct-outline" chevron onPress={() => router.push('/settings/tools')} />
          <Row label={t('personalizeMemory')} icon="book-outline" disabled />
          <Row label={t('personalizeTone')} icon="happy-outline" value={t('toneDefault')} disabled last />
        </Section>

        {Platform.OS !== 'web' ? (
          <Section title={t('connDeviceTitle')}>
            <Row label={t('connCalendar')} icon="calendar-outline" value={t(calSummary)} chevron onPress={() => router.push('/settings/calendar')} />
            <Row label={t('connReminders')} icon="alarm-outline" value={t(remSummary)} chevron onPress={() => router.push('/settings/reminders')} last />
          </Section>
        ) : null}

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
