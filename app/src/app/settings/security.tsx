// Zaštita: stanje tokena i brisanje. Token nikad ne prikazujemo, samo status.
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { deleteToken, loadToken, tokenBackend } from '@/storage/token';

export default function SecuritySettings() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    loadToken()
      .then((value) => setHasToken(value !== null && value !== ''))
      .catch(() => setHasToken(false));
  }, []);

  const removeToken = async () => {
    const ok = await dialog.confirm({
      title: t('settingsRemoveToken'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteToken();
      setHasToken(false);
      toast.show(t('settingsTokenRemoved'));
    } catch {
      toast.show(t('errorGeneric'), 'error');
    }
  };

  const footer = tokenBackend === 'web-dev-local' ? `${t('securityHint')}\n${t('settingsTokenWebWarning')}` : t('securityHint');

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navSecurity')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={footer}>
          <Row label={t('settingsToken')} value={hasToken ? t('tokenStored') : t('tokenEmpty')} disabled={!hasToken} last={!hasToken} />
          {hasToken ? <Row label={t('settingsRemoveToken')} danger onPress={removeToken} last /> : null}
        </Section>
      </ScrollView>
    </View>
  );
}
