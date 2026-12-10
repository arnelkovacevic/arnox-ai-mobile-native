// Modal Model: lista modela sa servera (oznake "alati" i "razmišljanje") i, za trenutni model,
// zasebna sekcija Razmišljanje (samo ako model to podržava).
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { fetchModels, phoneCloudModels, withPhoneCloud, type ModelsResult } from '@/api/models';
import { loadModelNames, loadSelectedModels } from '@/storage/openrouter';
import { ModelTabs } from '@/components/model-tabs';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { showThinkingSection } from '@/chat/tools-state';
import { modelIconFor, type ModelIconKind } from '@/chat/model-icon';
import { ModelIcon } from '@/components/model-icons';
import { CenteredDialog } from '@/components/centered-dialog';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  model: string;
  supportsThinking: boolean;
  thinking: boolean;
  onSelectModel: (name: string) => void;
  onThinking: (on: boolean) => void;
}

export function ModelSheet({ visible, onClose, model, supportsThinking, thinking, onSelectModel, onThinking }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [state, setState] = useState<{ loading: boolean; result: ModelsResult | null }>({ loading: false, result: null });
  // Pri svakom otvaranju: resetuj stanje (obrazac za promjenu propsa, bez sinhronog setState u efektu).
  // Kartica: lokalni (download) ili cloud (oblak). Pri otvaranju se bira kartica trenutnog modela.
  const [tab, setTab] = useState<'local' | 'cloud'>('local');
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setState({ loading: true, result: null });
      setTab(model.startsWith('openrouter:') ? 'cloud' : 'local');
    }
  }

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      // Cloud modeli izabrani na telefonu se prikazuju odmah, pa se lista sa servera dodaje kad stigne.
      const phone = phoneCloudModels(await loadSelectedModels(), await loadModelNames());
      if (!cancelled) setState({ loading: serverUrl !== null && token !== null, result: withPhoneCloud({ ok: false, code: 'unreachable' }, phone) });
      const result: ModelsResult =
        serverUrl && token ? await fetchModels(serverUrl, token) : { ok: false, code: 'unreachable' };
      if (!cancelled) setState({ loading: false, result: withPhoneCloud(result, phone) });
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const all = state.result?.ok ? state.result.models : [];
  const models = all.filter((m) => (tab === 'cloud') === (m.provider === 'openrouter'));

  return (
    <CenteredDialog visible={visible} title={t('modelSheetTitle')} onClose={onClose}>
      <ModelTabs value={tab} onChange={setTab} />
      {state.loading ? <ActivityIndicator color={colors.textSecondary} style={{ marginVertical: 16 }} /> : null}
      {!state.loading && tab === 'local' && state.result && !state.result.ok ? (
        <Text style={[styles.hint, { color: colors.danger }]}>{t('modelsError')}</Text>
      ) : null}
      {!state.loading && models.length === 0 && (tab === 'cloud' || state.result?.ok) ? (
        <Text style={styles.hint}>{tab === 'cloud' ? t('noAvailableModels') : t('noModels')}</Text>
      ) : null}
      {models.length > 0 ? (
        <View style={styles.group}>
          {models.map((m) => {
            const active = m.name === model;
            const tags = [m.supportsTools ? t('tagTools') : null, m.supportsThinking ? t('tagThinking') : null]
              .filter(Boolean)
              .join(' · ');
            return (
              <Pressable key={m.name} style={styles.row} onPress={() => onSelectModel(m.name)}>
                {modelIconFor(m.name) ? <ModelIcon kind={modelIconFor(m.name) as ModelIconKind} size={22} /> : null}
                <View style={styles.rowText}>
                  <Text style={[styles.label, active && { color: colors.accent }]}>{m.displayName ?? m.name}</Text>
                  {tags ? <Text style={styles.hint}>{tags}</Text> : null}
                </View>
                {active ? <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {showThinkingSection(supportsThinking) ? (
        <View style={styles.group}>
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.label}>{t('thinkingSection')}</Text>
              <Text style={styles.hint}>{t('thinkingHint')}</Text>
            </View>
            <Switch
              value={thinking}
              onValueChange={onThinking}
              trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>
      ) : null}
    </CenteredDialog>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    group: {
      backgroundColor: c.bg,
      borderRadius: Radius.card,
      paddingHorizontal: 14,
      marginTop: 6,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      minHeight: 52,
      paddingVertical: 8,
    },
    rowText: {
      flex: 1,
      gap: 2,
    },
    label: {
      color: c.text,
      fontSize: Type.body,
    },
    hint: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    notice: {
      color: c.textSecondary,
      fontSize: Type.small,
      marginBottom: 6,
      paddingHorizontal: 4,
    },
  });
}
