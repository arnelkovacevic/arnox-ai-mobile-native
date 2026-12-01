// Server i model: adresa, token (sigurni spremnik), "Testiraj vezu" (jedan GET /health, samo na klik),
// naziv modela i čuvanje. Aplikacija ne šalje zahtjeve dok se adresa ne upiše ovdje.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useToast } from '@/components/overlays';
import { InputRow, Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { clearServerUrl, getModel, getServerUrl, setModel, setServerUrl } from '@/storage/settings';
import { checkHealth } from '@/api/health';
import { pingServer } from '@/api/ping';
import { connectServer } from '@/startup/startup-flow';
import { decodePairingCode } from '@/startup/pairing-code';

export default function ServerSettings() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useLocalStyles(colors);

  const [serverUrl, setServerUrlInput] = useState(getServerUrl() ?? '');
  // Kod za povezivanje: kad je ispravan, popunjava adresu (sprema se tek nakon provjere /ping, kao i ručna adresa).
  const [pairCode, setPairCode] = useState('');
  const onPairCodeChange = (value: string) => {
    setPairCode(value);
    const decoded = decodePairingCode(value);
    if (decoded.ok) setServerUrlInput(decoded.url);
  };
  const [model, setModelInput] = useState(getModel());
  const [testing, setTesting] = useState(false);

  // Promjena adrese se sprema samo nakon uspješne provjere (/ping). Ista adresa se ne provjerava ponovo.
  const save = async () => {
    const trimmedUrl = serverUrl.trim();
    if (trimmedUrl) {
      if (trimmedUrl !== (getServerUrl() ?? '')) {
        const result = await connectServer(trimmedUrl, { ping: (url) => pingServer(url), save: (url) => setServerUrl(url) });
        if (!result.ok) {
          toast.show(t(result.key), 'error');
          return;
        }
      }
    } else {
      clearServerUrl();
    }
    setModel(model);
    toast.show(t('settingsSaved'));
  };

  // Jedan zahtjev na /health, samo na klik. Bez tokena: prijava se radi u aplikaciji (računi).
  const testConnection = async () => {
    if (testing) return;
    const url = serverUrl.trim();
    if (!url) {
      toast.show(t('testNoUrl'), 'error');
      return;
    }
    setTesting(true);
    const result = await checkHealth(url);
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
            label={t('pairCodeLabel')}
            value={pairCode}
            onChangeText={onPairCodeChange}
            placeholder={t('pairCodeExample')}
          />
          <InputRow
            label={t('settingsServerUrl')}
            value={serverUrl}
            onChangeText={setServerUrlInput}
            placeholder="https://"
            keyboardType="url"
          />
          <Row
            label={testing ? t('testBusy') : t('testConnection')}
            onPress={testConnection}
            disabled={testing}
            right={testing ? <ActivityIndicator color={colors.accent} /> : undefined}
            last
          />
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
