// Ekran "Gmail" (kao na screenshotu 30): opis, detalji veze, alati i prekid veze. Povezivanje ide sa Mac-a
// (npm run gmail:connect na serveru), pa ovdje nema dugmeta za prijavu.
import { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n, type TKey } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { GmailLogo } from '@/components/gmail-logo';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { CalendarApiError } from '@/api/calendar';
import { disconnectGmail, getGmailStatus, type GmailStatus } from '@/api/gmail';

function errorKey(err: unknown): TKey {
  if (err instanceof CalendarApiError) {
    if (err.code === 'network' || err.code === 'timeout') return 'profileNetwork';
    if (err.code === 'unauthorized') return 'calUnauthorized';
  }
  return 'errorGeneric';
}

export default function GmailScreen() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { t, lang } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const [status, setStatus] = useState<GmailStatus | null>(null);

  const load = useCallback(async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setStatus(await getGmailStatus(url, token));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      load().catch((err) => toast.show(t(errorKey(err)), 'error'));
    }, 0);
    return () => clearTimeout(id);
  }, [load, toast, t]);

  const disconnect = async () => {
    const ok = await dialog.confirm({
      title: t('gmailDisconnectTitle'),
      message: t('gmailDisconnectBody'),
      confirmText: t('gmailDisconnect'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    try {
      await disconnectGmail(url, token);
      toast.show(t('gmailDisconnected'));
      await load();
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
    }
  };

  const connected = status?.connected === true;
  const date = status?.connectedAt ? new Date(status.connectedAt).toLocaleDateString(lang) : '—';

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('gmailTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, marginBottom: 10 }}>
          <GmailLogo size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontSize: 20 }]}>{t('gmailTitle')}</Text>
            <Text style={styles.rowSubtitle}>{t('gmailDescription')}</Text>
          </View>
        </View>

        <Section title={t('gmailDetails')}>
          <Row label={t('gmailAuthor')} value={t('gmailAuthorValue')} disabled />
          <Row label={t('gmailCategory')} value={t('gmailCategoryValue')} disabled />
          <Row label={t('gmailAccess')} value={connected ? t('gmailAccessConnected') : t('gmailAccessNot')} disabled />
          {connected && status?.email ? <Row label={t('gmailAccount')} value={status.email} disabled /> : null}
          {connected ? <Row label={t('gmailConnectedAt')} value={date} disabled last /> : null}
        </Section>

        <Section>
          <Row label={t('gmailTools')} value={t('gmailToolsSummary')} chevron onPress={() => router.push('/settings/gmail-tools')} last={!connected} />
          {connected ? <Row label={t('gmailDisconnect')} icon="log-out-outline" danger onPress={() => void disconnect()} last /> : null}
        </Section>

        {!connected && status ? <Section footer={t('gmailConnectHint')}>{null}</Section> : null}
      </ScrollView>
    </View>
  );
}
