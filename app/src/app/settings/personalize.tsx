// Ekran "Personalizza" (kao u screenshotu): alati, memorija, ton i konektori. Konektori su
// pripremljeni, ali još nisu aktivni (dolaze u kasnijim fazama).
import { useEffect, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n, type TKey } from '@/i18n';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getCalendarState } from '@/api/calendar';
import { getRemindersState } from '@/api/reminders';
import { getContactsState } from '@/api/contacts';
import { getLocationState } from '@/api/location';
import { getGmailStatus } from '@/api/gmail';
import { GmailLogo } from '@/components/gmail-logo';
import { calendarSummaryKey } from '@/calendar/summary';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';

// Boje pločica za konektore (kao u screenshotu 26): bijela pločica za Apple aplikacije, brendirane boje za ostale.
const TILE = {
  location: { bg: '#FFFFFF', color: '#1E7BE6' },
  calendar: { bg: '#FFFFFF', color: '#E5484D' },
  reminders: { bg: '#FFFFFF', color: '#FF9F0A' },
  mail: { bg: '#FFFFFF', color: '#EA4335' },
  contacts: { bg: '#34C759', color: '#FFFFFF' },
  passwords: { bg: '#8E8E93', color: '#FFFFFF' },
};

export default function PersonalizeSettings() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { t } = useI18n();

  // Sažetak postavki kalendara (čitanje i pisanje), sa servera. Na webu se ne prikazuje.
  const [calSummary, setCalSummary] = useState<TKey>('calSummaryOff');
  const [remSummary, setRemSummary] = useState<TKey>('calSummaryOff');
  const [conSummary, setConSummary] = useState<TKey>('calSummaryOff');
  const [locSummary, setLocSummary] = useState<TKey>('calSummaryOff');
  const [gmailSummary, setGmailSummary] = useState<TKey>('gmailSummaryNot');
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
        try {
          const con = await getContactsState(url, token);
          setConSummary(calendarSummaryKey(con.read_mode, 'never'));
        } catch {
          // Bez veze ostaje zadnji prikaz.
        }
        try {
          const loc = await getLocationState(url, token);
          setLocSummary(calendarSummaryKey(loc.read_mode, 'never'));
        } catch {
          // Bez veze ostaje zadnji prikaz.
        }
        try {
          const g = await getGmailStatus(url, token);
          setGmailSummary(g.connected ? 'gmailSummaryConnected' : 'gmailSummaryNot');
        } catch {
          // Bez veze ostaje zadnji prikaz.
        }
      })();
    }, 0);
    return () => clearTimeout(id);
  }, []);


  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navPersonalize')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section>
          <Row label={t('personalizeTools')} icon="construct-outline" chevron onPress={() => router.push('/settings/tools')} />
          <Row label={t('personalizeMemory')} icon="book-outline" chevron onPress={() => router.push('/settings/archive')} />
          <Row label={t('personalizeTone')} icon="happy-outline" value={t('toneDefault')} disabled last />
        </Section>

        <View style={styles.divider} />
        {/* Naslov Konektori ispod razdjelnika, isti font kao naslov ekrana. */}
        <Text style={styles.connectorsHeading}>{t('plusConnectors')}</Text>

        {/* Aktivni konektori odvojeno (kalendar, podsjetnici), pa neaktivni dolje (pozicija, mail, kontakti, lozinke). */}
        {Platform.OS !== 'web' ? (
          <Section>
            <Row
              label={t('connCalendar')}
              icon="calendar"
              iconTile={TILE.calendar}
              value={t(calSummary)}
              chevron
              onPress={() => router.push('/settings/calendar')}
            />
            <Row
              label={t('connReminders')}
              icon="list"
              iconTile={TILE.reminders}
              value={t(remSummary)}
              chevron
              onPress={() => router.push('/settings/reminders')}
            />
            <Row
              label={t('connContacts')}
              icon="people"
              iconTile={TILE.contacts}
              value={t(conSummary)}
              chevron
              onPress={() => router.push('/settings/contacts')}
            />
            <Row
              label={t('connLocation')}
              icon="location"
              iconTile={TILE.location}
              value={t(locSummary)}
              chevron
              onPress={() => router.push('/settings/location')}
            />
            <Row
              label={t('gmailTitle')}
              iconNode={<GmailLogo size={32} />}
              value={t(gmailSummary)}
              chevron
              onPress={() => router.push('/settings/gmail')}
              last
            />
          </Section>
        ) : null}

        <Section footer={t('connectHint')}>
          <Row label={t('connPasswords')} icon="key" iconTile={TILE.passwords} value={t('connectSoon')} disabled last />
        </Section>
      </ScrollView>
    </View>
  );
}
