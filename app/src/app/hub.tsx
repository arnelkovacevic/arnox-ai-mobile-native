// Hub modela: pregled modela na serveru i njihovih mogućnosti (alati, slika). Samo čitanje;
// izbor modela je u razgovoru (pilula s nazivom modela).
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchModels, type ModelsResult } from '@/api/models';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { useI18n } from '@/i18n';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { ModelIcon } from '@/components/model-icons';
import { modelIconFor } from '@/chat/model-icon';
import { useTheme } from '@/theme/theme';

export default function HubScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [state, setState] = useState<{ loading: boolean; result: ModelsResult | null }>({ loading: true, result: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        if (!cancelled) setState({ loading: false, result: { ok: false, code: 'unreachable' } });
        return;
      }
      const result = await fetchModels(serverUrl, token);
      if (!cancelled) setState({ loading: false, result });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const models = state.result?.ok ? state.result.models : [];

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('hubTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Text style={{ color: colors.textSecondary, marginHorizontal: 22, marginBottom: 12, fontSize: 13 }}>
          {t('hubHint')}
        </Text>
        {state.loading ? (
          <ActivityIndicator color={colors.textSecondary} style={{ marginTop: 24 }} />
        ) : state.result && !state.result.ok ? (
          <Text style={{ color: colors.danger, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 }}>
            {t('modelsError')}
          </Text>
        ) : models.length === 0 ? (
          <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 24 }}>{t('hubEmpty')}</Text>
        ) : (
          <Section>
            {models.map((m, index) => {
              const caps = [m.supportsTools ? t('capTools') : null, m.supportsVision ? t('capVision') : null]
                .filter(Boolean)
                .join(' · ');
              const kind = modelIconFor(m.name);
              return (
                <Row
                  key={m.name}
                  label={m.name}
                  icon="cube-outline"
                  iconNode={kind ? <ModelIcon kind={kind} size={22} /> : undefined}
                  value={caps || '—'}
                  last={index === models.length - 1}
                />
              );
            })}
          </Section>
        )}
      </ScrollView>
    </View>
  );
}
