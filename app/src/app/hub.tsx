// Hub modela: pregled modela na serveru i njihovih mogućnosti (alati, slika). Samo čitanje;
// izbor modela je u razgovoru (pilula s nazivom modela). Dodir na model otvara detalje iz Ollame.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchModelInfo, fetchModels, withPhoneCloud, type ModelInfoResult, type ModelsResult } from '@/api/models';
import { loadPhoneCloudGroups, type CloudGroup } from '@/chat/phone-cloud';
import { CloudModelList } from '@/components/cloud-model-list';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { useI18n, type TKey } from '@/i18n';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { BottomSheet } from '@/components/bottom-sheet';
import { ModelIcon } from '@/components/model-icons';
import { ModelTabs, type ModelTab } from '@/components/model-tabs';
import { modelIconFor } from '@/chat/model-icon';
import { capabilityLines } from '@/chat/model-capabilities';
import { useTheme } from '@/theme/theme';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Ikona uz svaku sposobnost u modalu: alati (čekić), slike (galerija), zvuk, razmišljanje (sijalica), chat.
const CAPABILITY_ICON: Record<string, IconName> = {
  canChat: 'chatbubble-outline',
  cannotChat: 'chatbubble-outline',
  canTools: 'hammer-outline',
  cannotTools: 'hammer-outline',
  canVision: 'image-outline',
  cannotVision: 'image-outline',
  canAudio: 'volume-high-outline',
  cannotAudio: 'volume-high-outline',
  canThinking: 'bulb-outline',
  cannotThinking: 'bulb-outline',
};

// Ikona sposobnosti: ako se ne može, prigušena je i prekrižena.
function CapabilityNode({ name, supported, active, dim, strike }: { name: IconName; supported: boolean; active: string; dim: string; strike: string }) {
  return (
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={20} color={supported ? active : dim} />
      {supported ? null : <View style={{ position: 'absolute', width: 24, height: 1.5, backgroundColor: strike, transform: [{ rotate: '-45deg' }] }} />}
    </View>
  );
}

export default function HubScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [state, setState] = useState<{ loading: boolean; result: ModelsResult | null }>({ loading: true, result: null });
  // Model čiji su detalji otvoreni u donjem prozoru (null = zatvoren).
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ loading: boolean; result: ModelInfoResult | null }>({ loading: false, result: null });
  // Kartica: lokalni modeli (detalji iz Ollame) ili cloud modeli (bez detalja, samo ime i ikona).
  const [tab, setTab] = useState<ModelTab>('local');

  const [groups, setGroups] = useState<CloudGroup[]>([]);

  // Učitava se pri svakom povratku na ekran, da prekidači veza važe odmah.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const cloud = await loadPhoneCloudGroups();
        if (!cancelled) setGroups(cloud);
        const serverUrl = getServerUrl();
        const token = await loadToken().catch(() => null);
        const result: ModelsResult =
          serverUrl && token ? await fetchModels(serverUrl, token) : { ok: false, code: 'unreachable' };
        // withPhoneCloud pamti i imena cloud modela za prikaz u razgovoru.
        withPhoneCloud(result, cloud.flatMap((g) => g.models));
        if (!cancelled) setState({ loading: false, result });
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  // Detalji izabranog modela: svaki put iz servera (keš je na serveru, 10 min).
  useEffect(() => {
    if (selected === null) return;
    let cancelled = false;
    (async () => {
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        if (!cancelled) setDetail({ loading: false, result: { ok: false, code: 'unreachable' } });
        return;
      }
      const result = await fetchModelInfo(serverUrl, token, selected);
      if (!cancelled) setDetail({ loading: false, result });
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  // Otvaranje: odmah prikaži učitavanje, pa effect dohvaća detalje za izabrani model.
  function openDetail(name: string) {
    setDetail({ loading: true, result: null });
    setSelected(name);
  }

  const allModels = state.result?.ok ? state.result.models : [];
  const models = allModels.filter((m) => m.provider === 'ollama');
  const lines = detail.result?.ok ? capabilityLines(detail.result.info.capabilities) : null;
  // Ikona izabranog modela: ista kao u listi (Gemma, Qwen), a za ostale kocka.
  const selectedKind = selected ? modelIconFor(selected) : null;
  const selectedIcon = selectedKind ? (
    <ModelIcon kind={selectedKind} size={24} />
  ) : (
    <Ionicons name="cube-outline" size={22} color={colors.icon} />
  );

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('hubTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Text style={{ color: colors.textSecondary, marginHorizontal: 22, marginBottom: 12, fontSize: 13 }}>
          {t('hubHint')}
        </Text>
        <View style={{ marginHorizontal: 16 }}>
          <ModelTabs value={tab} onChange={setTab} />
        </View>
        {state.loading ? (
          <ActivityIndicator color={colors.textSecondary} style={{ marginTop: 24 }} />
        ) : tab === 'cloud' ? (
          groups.length === 0 ? (
            <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 }}>
              {t('noAvailableModels')}
            </Text>
          ) : (
            <View style={{ marginHorizontal: 16 }}>
              <CloudModelList groups={groups} cardColor={colors.surfaceHigh} />
            </View>
          )
        ) : state.result && !state.result.ok ? (
          <Text style={{ color: colors.danger, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 }}>
            {t('modelsError')}
          </Text>
        ) : models.length === 0 ? (
          <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 }}>
            {t('hubEmpty')}
          </Text>
        ) : (
          <Section>
            {models.map((m, index) => {
              const kind = modelIconFor(m.name);
              return (
                <Row
                  key={m.name}
                  label={m.displayName ?? m.name}
                  icon="cube-outline"
                  iconNode={kind ? <ModelIcon kind={kind} size={22} /> : undefined}
                  onPress={() => openDetail(m.name)}
                  last={index === models.length - 1}
                />
              );
            })}
          </Section>
        )}
      </ScrollView>

      <BottomSheet
        visible={selected !== null}
        title={selected ?? ''}
        titleIcon={selected !== null ? selectedIcon : undefined}
        onClose={() => setSelected(null)}
      >
        {detail.loading ? (
          <ActivityIndicator color={colors.textSecondary} style={{ marginVertical: 24 }} />
        ) : detail.result && !detail.result.ok ? (
          <Text style={{ color: colors.danger, textAlign: 'center', marginVertical: 24, paddingHorizontal: 12 }}>
            {t(detail.result.code === 'not_found' ? 'modelInfoNotFound' : 'modelInfoError')}
          </Text>
        ) : detail.result?.ok && lines ? (
          <View>
            <Section>
              <Row label={t('modelInfoFamily')} value={detail.result.info.family ?? '—'} />
              <Row label={t('modelInfoSize')} value={detail.result.info.parameterSize ?? '—'} />
              <Row label={t('modelInfoQuant')} value={detail.result.info.quantization ?? '—'} />
              <Row
                label={t('modelInfoContext')}
                value={
                  detail.result.info.contextLength !== null
                    ? t('modelInfoTokens', { n: detail.result.info.contextLength.toLocaleString() })
                    : '—'
                }
                last
              />
            </Section>
            <Text style={{ color: colors.textSecondary, marginHorizontal: 22, marginTop: 16, marginBottom: 6, fontSize: 13 }}>
              {t('modelInfoCan')}
            </Text>
            <Section>
              {lines.can.length === 0 ? (
                <Row label="—" last />
              ) : (
                lines.can.map((key: TKey, i) => (
                  <Row
                    key={key}
                    label={t(key)}
                    iconNode={<CapabilityNode name={CAPABILITY_ICON[key] ?? 'ellipse-outline'} supported active={colors.text} dim={colors.textSecondary} strike={colors.textSecondary} />}
                    last={i === lines.can.length - 1}
                  />
                ))
              )}
            </Section>
            <Text style={{ color: colors.textSecondary, marginHorizontal: 22, marginTop: 16, marginBottom: 6, fontSize: 13 }}>
              {t('modelInfoCannot')}
            </Text>
            <Section>
              {lines.cannot.length === 0 ? (
                <Row label="—" last />
              ) : (
                lines.cannot.map((key: TKey, i) => (
                  <Row
                    key={key}
                    label={t(key)}
                    iconNode={<CapabilityNode name={CAPABILITY_ICON[key] ?? 'ellipse-outline'} supported={false} active={colors.text} dim={colors.textSecondary} strike={colors.textSecondary} />}
                    last={i === lines.cannot.length - 1}
                  />
                ))
              )}
            </Section>
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}
