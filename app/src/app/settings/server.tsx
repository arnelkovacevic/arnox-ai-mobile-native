// Server i model: adresa, kod za povezivanje, "Testiraj vezu" (jedan GET /health, samo na klik).
// Model se bira iz istog izbora kao u chatu (sa ikonama) i čuva se odmah. Aplikacija ne šalje zahtjeve
// dok se adresa ne upiše ovdje.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useToast } from '@/components/overlays';
import { InputRow, Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { ModelSheet } from '@/components/model-sheet';
import { ModelIcon } from '@/components/model-icons';
import { modelIconFor } from '@/chat/model-icon';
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
  // Zadani model: bira se u izboru modela (kao u chatu) i čuva se odmah, bez dugmeta za čuvanje.
  const [model, setModelState] = useState(getModel());
  const [modelOpen, setModelOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  // Rezultat provjere veze: siva (nije provjereno), zelena (uspješno), crvena (nije uspjelo). Ne čuva se.
  const [testResult, setTestResult] = useState<'idle' | 'ok' | 'fail'>('idle');
  const wifiColor = testResult === 'ok' ? colors.success : testResult === 'fail' ? colors.danger : colors.textSecondary;
  const onPickModel = (name: string) => {
    setModel(name);
    setModelState(getModel());
    setModelOpen(false);
  };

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
    // Uspjeh je samo kad server i Ollama odgovaraju; inače je crveno.
    setTestResult(result.kind === 'ok' && result.ollamaReachable ? 'ok' : 'fail');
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
            iconNode={<Ionicons name="wifi" size={22} color={wifiColor} />}
            right={testing ? <ActivityIndicator color={colors.accent} /> : undefined}
            last
          />
        </Section>

        <Section title={t('sectionModel')} footer={t('modelHint')}>
          <Row
            label={model}
            subtitle={t('defaultModelLabel')}
            iconNode={
              modelIconFor(model) ? (
                <ModelIcon kind={modelIconFor(model) as 'gemma' | 'qwen'} size={22} />
              ) : (
                <Ionicons name="cube-outline" size={22} color={colors.icon} />
              )
            }
            onPress={() => setModelOpen(true)}
            last
          />
        </Section>

        <Section title={t('sectionSystem')}>
          <Row label={t('navSystem')} icon="pulse-outline" onPress={() => router.push('/settings/system')} last />
        </Section>

        <ModelSheet
          visible={modelOpen}
          onClose={() => setModelOpen(false)}
          model={model}
          supportsThinking={false}
          thinking={false}
          onSelectModel={onPickModel}
          onThinking={() => undefined}
        />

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
