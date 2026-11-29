// Server i model: adresa, token (sigurni spremnik), "Testiraj vezu" (jedan GET /health, samo na klik),
// naziv modela i čuvanje. Aplikacija ne šalje zahtjeve dok se adresa ne upiše ovdje.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { InputRow, Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { clearServerUrl, getModel, getServerUrl, setModel, setServerUrl } from '@/storage/settings';
import { deleteToken, loadToken, saveToken } from '@/storage/token';
import { checkHealth } from '@/api/health';

export default function ServerSettings() {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useLocalStyles(colors);

  const [serverUrl, setServerUrlInput] = useState(getServerUrl() ?? '');
  const [model, setModelInput] = useState(getModel());
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    loadToken()
      .then((value) => setHasToken(value !== null && value !== ''))
      .catch(() => setHasToken(false));
  }, []);

  const save = async () => {
    const trimmedUrl = serverUrl.trim();
    if (trimmedUrl) {
      if (!setServerUrl(trimmedUrl)) {
        toast.show(t('settingsInvalidUrl'), 'error');
        return;
      }
    } else {
      clearServerUrl();
    }
    setModel(model);
    if (token.trim()) {
      try {
        await saveToken(token.trim());
        setToken('');
        setHasToken(true);
      } catch {
        toast.show(t('errorGeneric'), 'error');
        return;
      }
    }
    toast.show(t('settingsSaved'));
  };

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

  // Jedan zahtjev na /health, samo na klik. Token iz sigurnog spremnika (web: localStorage).
  const testConnection = async () => {
    if (testing) return;
    const url = serverUrl.trim();
    if (!url) {
      toast.show(t('testNoUrl'), 'error');
      return;
    }
    let stored: string | null = null;
    try {
      stored = await loadToken();
    } catch {
      stored = null;
    }
    if (!stored) {
      toast.show(t('testNoToken'), 'error');
      return;
    }
    setTesting(true);
    const result = await checkHealth(url, stored);
    setTesting(false);
    switch (result.kind) {
      case 'ok':
        if (result.ollamaReachable) toast.show(t('testOk'));
        else toast.show(t('testOllamaDown'), 'error');
        return;
      case 'unauthorized':
        toast.show(t('testUnauthorized'), 'error');
        return;
      case 'unreachable':
        toast.show(t('testUnreachable'), 'error');
        return;
      case 'timeout':
        toast.show(t('testTimeout'), 'error');
        return;
      case 'unexpected':
        toast.show(t('testUnexpected', { status: result.status }), 'error');
        return;
      case 'bad-url':
        toast.show(t('settingsInvalidUrl'), 'error');
        return;
    }
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navServerModel')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Section title={t('sectionServer')} footer={`${t('serverHint')}\n${t('testHint')}`}>
          <InputRow
            label={t('settingsServerUrl')}
            value={serverUrl}
            onChangeText={setServerUrlInput}
            placeholder="https://"
            keyboardType="url"
          />
          <InputRow
            label={t('settingsToken')}
            value={token}
            onChangeText={setToken}
            placeholder={hasToken ? t('tokenStored') : t('tokenEmpty')}
            secure
          />
          <Row
            label={testing ? t('testBusy') : t('testConnection')}
            onPress={testConnection}
            disabled={testing}
            right={testing ? <ActivityIndicator color={colors.accent} /> : undefined}
            last={!hasToken}
          />
          {hasToken ? <Row label={t('settingsRemoveToken')} danger onPress={removeToken} last /> : null}
        </Section>

        <Section title={t('sectionModel')} footer={t('modelHint')}>
          <InputRow label={t('settingsModel')} value={model} onChangeText={setModelInput} last />
        </Section>

        <View style={local.saveWrap}>
          <Pressable style={local.saveButton} onPress={save}>
            <Text style={local.saveText}>{t('save')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function useLocalStyles(c: { accent: string; accentText: string }) {
  return StyleSheet.create({
    saveWrap: {
      marginHorizontal: 16,
    },
    saveButton: {
      height: 52,
      borderRadius: Radius.pill,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveText: {
      color: c.accentText,
      fontSize: Type.title,
      fontWeight: '600',
    },
  });
}
