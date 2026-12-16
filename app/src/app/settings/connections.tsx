// Veze (cloud i lokalni provajderi), po uzoru na ekran "Connections": glavni prekidač, tvoje veze
// (jedan red sa prekidačem po vezi; klik na ime otvara modele) i lista za dodavanje. Aktivni su Mistral, Kimi, DeepSeek, OpenAI, Anthropic, Gemini i OpenRouter.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDialog } from '@/components/overlays';
import { ModelGlyph } from '@/components/model-glyph';
import { ProviderIcon } from '@/components/provider-icon';
import { SettingsHeader, Section } from '@/components/settings-ui';
import { CLOUD_PROVIDERS, type CloudProviderConfig } from '@/connections/cloud-config';
import { filterProviders, PROVIDERS, providersInGroup, type Provider, type ProviderGroup } from '@/connections/providers';
import { useI18n, type TKey } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { getFlag, setFlag } from '@/storage/settings';

type Check = 'idle' | 'checking' | 'ok' | 'fail';

const GROUP_LABEL: Record<ProviderGroup, TKey> = {
  cloud: 'connGroupCloud',
  local: 'connGroupLocal',
  more: 'connGroupMore',
};

export default function ConnectionsScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors.text, colors.textSecondary, colors.bg, colors.surfaceHigh, colors.accent), [colors]);

  const [masterOn, setMasterOn] = useState(() => getFlag('connectionsEnabled', true));
  // Koje veze imaju sačuvan ključ na telefonu.
  const [keys, setKeys] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');

  // Učitavanje stanja veza (ključ se samo provjerava da li postoji, ne prikazuje se).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const found: Record<string, boolean> = {};
      for (const c of CLOUD_PROVIDERS) found[c.id] = Boolean(await c.store.loadKey());
      if (!cancelled) setKeys(found);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function onMaster(on: boolean) {
    setMasterOn(on);
    setFlag('connectionsEnabled', on);
  }

  const added = CLOUD_PROVIDERS.filter((c) => keys[c.id]);

  const filtered = filterProviders(PROVIDERS, query);

  return (
    <View style={[s.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('connTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <View style={s.masterCard}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.masterTitle}>{t('connMaster')}</Text>
            <Text style={s.hint}>{t('connMasterHint')}</Text>
          </View>
          <Switch
            value={masterOn}
            onValueChange={onMaster}
            trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Section title={t('connYour')}>
          {added.map((c) => (
            <ConnectionCard
              key={c.id}
              config={c}
              masterOn={masterOn}
              onRemoved={() => setKeys((prev) => ({ ...prev, [c.id]: false }))}
              styles={s}
            />
          ))}
          {added.length === 0 ? <Text style={s.notice}>{t('connNone')}</Text> : null}
        </Section>

        {/* Divider da "Dodaj vezu" bude odvojen od prethodne sekcije */}
        <View style={s.divider} />

        <Section title={t('connAdd')}>
          <View style={s.searchRow}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('connSearch')}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              style={s.search}
            />
          </View>
          {(['cloud', 'local', 'more'] as ProviderGroup[]).map((group) => {
            const items = providersInGroup(filtered, group);
            if (items.length === 0) return null;
            return (
              <View key={group}>
                <Text style={s.groupLabel}>{t(GROUP_LABEL[group])}</Text>
                {items.map((p) => (
                  <ProviderRow
                    key={p.id}
                    provider={p}
                    added={isAdded(p, keys)}
                    onPress={
                      isCloudId(p.id)
                        ? () => router.push(`/settings/${p.id as CloudProviderConfig['id']}`)
                        : p.id === 'ollama'
                          ? () => router.push('/settings/server')
                          : undefined
                    }
                    labels={{ added: t('connAdded'), soon: t('connSoon') }}
                    colors={{ text: colors.text, muted: colors.textSecondary, icon: colors.icon, accent: colors.accent }}
                    styles={s}
                  />
                ))}
              </View>
            );
          })}
          {filtered.length === 0 ? <Text style={s.notice}>{t('connNoMatch')}</Text> : null}
        </Section>
      </ScrollView>
    </View>
  );
}

function isCloudId(id: string): boolean {
  return CLOUD_PROVIDERS.some((c) => c.id === id);
}

function isAdded(p: Provider, keys: Record<string, boolean>): boolean {
  return p.alwaysAdded === true || keys[p.id] === true;
}

// Jedna dodata veza: status, prekidač, a raširena kartica pokazuje modele i radnje (provjeri, uredi, ukloni).
function ConnectionCard({
  config,
  masterOn,
  onRemoved,
  styles: s,
}: {
  config: CloudProviderConfig;
  masterOn: boolean;
  onRemoved: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const router = useRouter();
  const dialog = useDialog();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [check, setCheck] = useState<Check>('idle');
  const [selected, setSelected] = useState<string[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const { id, name, store } = config;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sel = await store.loadModels();
      const en = await store.loadEnabled();
      if (cancelled) return;
      setSelected(sel);
      setEnabled(en);
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  async function onToggle(on: boolean) {
    setEnabled(on);
    await store.saveEnabled(on);
  }

  // Provjera konekcije sa sačuvanim ključem (ključ se ne prikazuje).
  async function onCheck() {
    const key = await store.loadKey();
    if (!key) {
      setCheck('fail');
      return;
    }
    setCheck('checking');
    const res = await config.fetchModels(key);
    setCheck(res.ok ? 'ok' : 'fail');
  }

  async function onRemove() {
    const ok = await dialog.confirm({
      title: t('connRemoveTitle'),
      message: t('connRemoveBody', { name }),
      confirmText: t('connRemoveConfirm'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    await store.clear();
    onRemoved();
  }

  // Siv na otvaranju; posle provjere zelen ili crven prema rezultatu.
  const wifiColor = check === 'ok' ? '#34C759' : check === 'fail' ? colors.danger : colors.textSecondary;
  const statusLabel =
    !enabled || !masterOn ? t('connStatusOff') : check === 'ok' ? t('connOk') : check === 'fail' ? t('connFail') : check === 'checking' ? t('connChecking') : t('connStatusOn');

  return (
    <View style={s.card}>
      <View style={s.line}>
        <Pressable style={s.lineMain} onPress={() => setExpanded((v) => !v)} accessibilityLabel={name}>
          <ProviderIcon icon={id} size={24} color={colors.icon} />
          <View style={{ flex: 1 }}>
            <Text style={s.lineTitle}>{name}</Text>
            <View style={s.statusRow}>
              <View style={[s.dot, { backgroundColor: wifiColor }]} />
              <Text style={s.hint}>{statusLabel}</Text>
            </View>
          </View>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
        </Pressable>
        <Switch
          value={enabled}
          onValueChange={onToggle}
          disabled={!masterOn}
          trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      </View>

      {expanded ? (
        <View style={s.expand}>
          {selected.length === 0 ? <Text style={s.hint}>{t('orModelsNone')}</Text> : null}
          {selected.map((model) => (
            <View key={model} style={s.modelLine}>
              <ModelGlyph id={model} size={20} />
              <Text style={s.modelName} numberOfLines={1}>{model}</Text>
            </View>
          ))}
          <View style={s.actions}>
            <Pressable onPress={onCheck} style={s.actionBtn} accessibilityLabel={t('connCheck')}>
              <Ionicons name="wifi-outline" size={20} color={wifiColor} />
            </Pressable>
            <Pressable
              onPress={() => router.push(`/settings/${id}`)}
              style={s.actionBtn}
              accessibilityLabel={t('connEdit')}
            >
              <Ionicons name="pencil-outline" size={20} color={colors.icon} />
            </Pressable>
            <Pressable onPress={onRemove} style={s.actionBtn} accessibilityLabel={t('connRemove')}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ProviderRow({
  provider,
  added,
  onPress,
  labels,
  colors,
  styles,
}: {
  provider: Provider;
  added: boolean;
  onPress?: () => void;
  labels: { added: string; soon: string };
  colors: { text: string; muted: string; icon: string; accent: string };
  styles: ReturnType<typeof makeStyles>;
}) {
  const disabled = !provider.active;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.providerRow, disabled && { opacity: 0.45 }]}
      accessibilityLabel={provider.name}
    >
      <ProviderIcon icon={provider.icon} size={22} color={disabled ? colors.muted : colors.icon} />
      <Text style={[styles.providerName, { color: disabled ? colors.muted : colors.text }]} numberOfLines={1}>
        {provider.name}
      </Text>
      {added ? (
        <Text style={[styles.tag, { color: colors.accent }]}>✓ {labels.added}</Text>
      ) : disabled ? (
        <Text style={styles.tag}>{labels.soon}</Text>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      )}
    </Pressable>
  );
}

function makeStyles(text: string, muted: string, bg: string, surface: string, accent: string) {
  return StyleSheet.create({
    page: { flex: 1 },
    masterCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginHorizontal: 16,
      marginTop: 4,
      marginBottom: 8,
      padding: 14,
      borderRadius: 16,
      backgroundColor: surface,
    },
    masterTitle: { color: text, fontSize: 16, fontWeight: '600' },
    hint: { color: muted, fontSize: 13 },
    notice: { color: muted, fontSize: 14, paddingHorizontal: 16, paddingVertical: 10 },
    card: { marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, backgroundColor: surface },
    line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    lineMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
    lineTitle: { color: text, fontSize: 16, fontWeight: '600' },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    expand: { marginTop: 12, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: bg },
    modelLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    modelName: { color: text, fontSize: 14, flex: 1 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
    actionBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: bg },
    divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, marginTop: 22, marginBottom: 6, backgroundColor: muted, opacity: 0.4 },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: surface },
    search: { flex: 1, color: text, paddingVertical: 10, fontSize: 15 },
    groupLabel: { color: muted, fontSize: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    providerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    providerName: { flex: 1, fontSize: 15 },
    tag: { fontSize: 13, color: muted },
  });
}
