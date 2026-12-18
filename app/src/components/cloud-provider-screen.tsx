// Ekran cloud provajdera (OpenRouter, Gemini, Anthropic, OpenAI, DeepSeek, Kimi, Mistral; modeli direktno sa telefona): status veze, unos ključa (sa automatskom provjerom
// posle čuvanja i dugmetom za test), izabrani modeli i lista. Ključ se čuva u sigurnom spremištu telefona.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterModels, toggleModel, type OpenRouterModel } from '@/api/openrouter-models';
import type { CloudProviderConfig } from '@/connections/cloud-config';
import { ModelGlyph } from '@/components/model-glyph';
import { ProviderIcon } from '@/components/provider-icon';
import { SettingsHeader } from '@/components/settings-ui';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';

type Status = 'idle' | 'checking' | 'ok' | 'fail';

// Podatak "prima slike" iz liste modela, samo za modele za koje ga provajder daje.
function visionOf(models: OpenRouterModel[]): Record<string, boolean> {
  return Object.fromEntries(models.flatMap((m) => (m.vision === undefined ? [] : [[m.id, m.vision]])));
}

export function CloudProviderScreen({ config }: { config: CloudProviderConfig }) {
  const { id: providerId, name, store, fetchModels } = config;
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors.text, colors.textSecondary, colors.bg, colors.surfaceHigh, colors.accent, colors.danger), [colors]);

  const [hasKey, setHasKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [models, setModels] = useState<OpenRouterModel[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');

  // Pri otvaranju: da li ključ postoji, izabrani modeli i provjera konekcije (ključ se ne prikazuje).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const key = await store.loadKey();
      const sel = await store.loadModels();
      if (cancelled) return;
      setHasKey(key !== null && key !== '');
      setSelected(sel);
      if (key) {
        const res = await fetchModels(key);
        if (cancelled) return;
        if (res.ok) {
          setModels(res.models);
          setStatus('ok');
          // Osvježi i podatak o slikama (i za veze dodane prije nego što je postojao).
          await store.saveVision(visionOf(res.models));
        } else {
          setStatus('fail');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, fetchModels]);

  // Provjera konekcije sa sačuvanim ključem (dugme "Testiraj vezu" i automatski posle čuvanja).
  async function testConnection(key: string | null) {
    if (!key) {
      setStatus('fail');
      setNotice(t('orErrNoKey'));
      return;
    }
    setStatus('checking');
    const res = await fetchModels(key);
    if (!res.ok) {
      setStatus('fail');
      setNotice(t(res.code === 'unauthorized' ? 'orErrUnauthorized' : 'orErrUnreachable', { name }));
      return;
    }
    setModels(res.models);
    setStatus('ok');
    setNotice(null);
    await store.saveVision(visionOf(res.models));
    // Sačuvaj imena modela da lista radi i bez servera.
    await store.saveNames(Object.fromEntries(res.models.map((m) => [m.id, m.name])));
  }

  // Čuvanje ključa, pa odmah automatska provjera. Prazno polje zadržava sačuvani ključ.
  async function onSaveKey() {
    const trimmed = keyInput.trim();
    if (trimmed === '') {
      if (hasKey) await testConnection(await store.loadKey());
      else setNotice(t('orErrNoKey'));
      return;
    }
    await store.saveKey(trimmed);
    setKeyInput('');
    setHasKey(true);
    setNotice(t('orKeySaved'));
    await testConnection(trimmed);
  }

  async function onRemoveKey() {
    await store.clear();
    setHasKey(false);
    setSelected([]);
    setModels([]);
    setStatus('idle');
    setNotice(t('orKeyRemoved'));
  }

  async function persist(next: string[]) {
    setSelected(next);
    await store.saveModels(next);
  }

  // Verifica se otključa tek kad se u polje za ključ nešto upiše.
  const verifyDisabled = keyInput.trim() === '';
  const visible = filterModels(models, query);
  const nameOf = (id: string) => models.find((m) => m.id === id)?.name ?? id;
  const dot = status === 'fail' ? colors.danger : status === 'checking' ? colors.textSecondary : '#34C759';
  const statusText =
    status === 'checking' ? t('connChecking') : status === 'ok' ? t('connOk') : status === 'fail' ? t('connFail') : t('connStatusOn');

  return (
    // Tastatura: polje za ključ i pretragu se podižu iznad nje (na Androidu edge-to-edge ne mijenja prozor).
    <KeyboardAvoidingView style={[s.page, { paddingTop: top + 8 }]} behavior="padding">
      <SettingsHeader title={`${t('navConnections')} · ${name}`} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {/* Status veze */}
        <View style={s.card}>
          <View style={s.headRow}>
            <ProviderIcon icon={providerId} size={28} color={colors.icon} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{name}</Text>
              <View style={s.statusRow}>
                <View style={[s.dot, { backgroundColor: dot }]} />
                <Text style={s.hint}>{statusText}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* API ključ: polje, pa dugmad ispod */}
        <View style={s.card}>
          <Text style={s.sectionTitle}>{t('orKeyTitle')}</Text>
          <Text style={s.hint}>{t('orKeyHint', { name })}</Text>
          {config.noticeKey ? <Text style={s.hint}>{t(config.noticeKey)}</Text> : null}
          <TextInput
            value={keyInput}
            onChangeText={setKeyInput}
            placeholder={hasKey ? t('orKeyPlaceholderSaved') : t('orKeyPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
          />
          <View style={s.buttons}>
            <Pressable style={[s.btn, s.btnPrimary]} onPress={onSaveKey} accessibilityLabel={t('orKeySave')}>
              <Ionicons name="checkmark-outline" size={18} color="#FFFFFF" />
              <Text style={s.btnPrimaryText}>{t('orKeySave')}</Text>
            </Pressable>
            <Pressable
              style={[s.btn, s.btnGhost, verifyDisabled && { opacity: 0.4 }]}
              onPress={() => testConnection(keyInput.trim() || null)}
              disabled={verifyDisabled}
              accessibilityLabel={t('orVerify')}
            >
              {status === 'checking' ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Ionicons name="wifi-outline" size={18} color={colors.text} />
              )}
              <Text style={s.btnGhostText}>{t('orVerify')}</Text>
            </Pressable>
          </View>
          {notice ? <Text style={[s.hint, { color: status === 'fail' ? colors.danger : colors.textSecondary }]}>{notice}</Text> : null}
          {hasKey ? (
            <Pressable onPress={onRemoveKey} style={s.removeRow} accessibilityLabel={t('orKeyRemove')}>
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
              <Text style={[s.removeText, { color: colors.danger }]}>{t('orKeyRemove')}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Izabrani modeli */}
        <View style={s.card}>
          <Text style={s.sectionTitle}>{t('orModels')}</Text>
          <Text style={s.hint}>{selected.length > 0 ? t('orModelsCount', { n: selected.length }) : t('orModelsNone')}</Text>
          {selected.map((id) => (
            <View key={id} style={s.selectedRow}>
              <ModelGlyph id={id} size={22} />
              <View style={{ flex: 1 }}>
                <Text style={s.modelName} numberOfLines={1}>{nameOf(id)}</Text>
                <Text style={s.modelId} numberOfLines={1}>{id}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Lista modela sa pretragom */}
        <View style={s.card}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('orSearch')}
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
          />
          <View style={s.toolRow}>
            <Pressable onPress={() => persist(Array.from(new Set([...selected, ...visible.map((m) => m.id)])))}>
              <Text style={s.link}>{t('orSelectAll')}</Text>
            </Pressable>
            <Pressable onPress={() => persist([])}>
              <Text style={s.link}>{t('orClear')}</Text>
            </Pressable>
          </View>
          {models.length === 0 ? <Text style={s.hint}>{t('orEmpty')}</Text> : null}
          {visible.map((m) => {
            const on = selected.includes(m.id);
            return (
              <Pressable key={m.id} style={s.modelRow} onPress={() => persist(toggleModel(selected, m.id))} accessibilityLabel={m.name}>
                <ModelGlyph id={m.id} size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={s.modelName} numberOfLines={1}>{m.name}</Text>
                  <Text style={s.modelId} numberOfLines={1}>{m.id}</Text>
                </View>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.accent : colors.textSecondary} />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(text: string, muted: string, bg: string, surface: string, accent: string, danger: string) {
  return StyleSheet.create({
    page: { flex: 1 },
    card: { marginHorizontal: 16, marginTop: 12, padding: 16, borderRadius: 18, backgroundColor: surface, gap: 10 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { color: text, fontSize: 17, fontWeight: '700' },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    hint: { color: muted, fontSize: 13 },
    sectionTitle: { color: text, fontSize: 15, fontWeight: '600' },
    input: { color: text, backgroundColor: bg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 2 },
    btn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 46,
      borderRadius: 23,
    },
    btnPrimary: { backgroundColor: accent },
    btnPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
    btnGhost: { backgroundColor: bg, borderWidth: StyleSheet.hairlineWidth, borderColor: muted },
    btnGhostText: { color: text, fontSize: 15, fontWeight: '600' },
    removeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
    removeText: { fontSize: 14, fontWeight: '600' },
    selectedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    modelRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: bg },
    modelName: { color: text, fontSize: 15 },
    modelId: { color: muted, fontSize: 12 },
    toolRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
    link: { color: accent, fontSize: 14, fontWeight: '600' },
  });
}
