// Glas: prekidač "Dopusti glas" (mikrofon u chatu), stanje prepisivanja na serveru, dozvola za mikrofon,
// zadani jezik i modeli koji prijavljuju zvuk. Tekst u govor je za sljedeću fazu.
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AudioModule } from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { Row, Section, SettingsHeader, ToggleRow, useSettingsStyles } from '@/components/settings-ui';
import { ModelIcon } from '@/components/model-icons';
import { modelIconFor } from '@/chat/model-icon';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/theme';
import { getFlag, getServerUrl, setFlag } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { fetchVoiceStatus, type VoiceStatus } from '@/api/voice';
import { fetchModels, type ModelsResult } from '@/api/models';

export default function VoiceSettings() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { colors } = useTheme();
  const [allowed, setAllowed] = useState(getFlag('voiceAllowed', true));
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [micGranted, setMicGranted] = useState<boolean | null>(null);
  const [models, setModels] = useState<ModelsResult | null>(null);

  // Stanje se čita pri otvaranju: server, dozvola za mikrofon i modeli.
  useEffect(() => {
    let alive = true;
    AudioModule.getRecordingPermissionsAsync()
      .then((p) => {
        if (alive) setMicGranted(p.granted);
      })
      .catch(() => undefined);
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      const [st, md] = await Promise.all([fetchVoiceStatus(url, token), fetchModels(url, token)]);
      if (!alive) return;
      setStatus(st);
      setModels(md);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const audioModels = models?.ok ? models.models.filter((m) => m.supportsAudio) : [];
  const onAllowed = (on: boolean) => {
    setAllowed(on);
    setFlag('voiceAllowed', on);
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navVoice')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={t('voiceAllowHint')}>
          <ToggleRow label={t('voiceAllow')} value={allowed} onChange={onAllowed} last />
        </Section>

        <Section title={t('voiceSectionEngine')}>
          <Row label={t('voiceEngineName')} value={status === null ? t('voiceStatusUnknown') : status.available ? t('voiceStatusReady') : t('voiceStatusNotReady')} />
          <Row label={t('voiceModelLabel')} value={status?.model ?? '—'} />
          <Row label={t('voiceLanguageLabel')} value={t('voiceLanguageAuto')} />
          <Row
            label={t('voiceMicLabel')}
            value={micGranted === null ? '—' : micGranted ? t('voiceMicGranted') : t('voiceMicDenied')}
            last
          />
        </Section>

        <Section title={t('voiceModelsSection')} footer={t('voiceModelsHint')}>
          {audioModels.length === 0 ? (
            <Row label={t('voiceModelsNone')} last />
          ) : (
            audioModels.map((m, i) => {
              const kind = modelIconFor(m.name);
              return (
                <Row
                  key={m.name}
                  label={m.name}
                  iconNode={kind ? <ModelIcon kind={kind} size={22} /> : <Ionicons name="cube-outline" size={22} color={colors.icon} />}
                  last={i === audioModels.length - 1}
                />
              );
            })
          )}
        </Section>

        <Section title={t('voiceTtsLabel')}>
          <Row label={t('voiceTtsLabel')} value={t('voiceTtsValue')} last />
        </Section>
      </ScrollView>
    </View>
  );
}
