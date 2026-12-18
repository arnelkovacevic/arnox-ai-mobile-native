// Slike: izbor modela (Lokalni i Cloud), opis, format i stil, pa galerija. Cloud slike pravi provajder direktno
// za telefon i čuvaju se na telefonu; lokalne pravi i čuva server korisnika.
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteAttachment } from '@/api/attachments';
import { generateCloudImage } from '@/api/image-gen';
import { fetchImageModels, IMAGE_PROVIDERS, type ImageProvider } from '@/api/image-models';
import { generateLocalImage, listImages, listLocalImageModels, type GeneratedImage, type ImageFormat, type ImagesError } from '@/api/images';
import { phoneCloudModels } from '@/api/models';
import { addPhoneImage, deletePhoneImage, listPhoneImages, type PhoneImage } from '@/images/phone-gallery';
import { deleteLocalImage } from '@/attachments/image-files';
import { useLocalImage } from '@/attachments/use-local-image';
import { useAppDrawer } from '@/components/app-drawer';
import { CenteredDialog } from '@/components/centered-dialog';
import { CloudModelList } from '@/components/cloud-model-list';
import { GeneratingCard } from '@/components/generating-card';
import { ModelGlyph } from '@/components/model-glyph';
import { ModelTabs, type ModelTab } from '@/components/model-tabs';
import { ImageViewerProvider, useImageViewer } from '@/components/image-viewer';
import { useDialog, useToast } from '@/components/overlays';
import { ProviderIcon } from '@/components/provider-icon';
import { RoundHeaderButton, useSettingsStyles } from '@/components/settings-ui';
import { errorKeyFor } from '@/chat/history';
import { cloudState, type CloudGroup } from '@/chat/phone-cloud';
import { cloudConfig } from '@/connections/cloud-config';
import { useI18n, type TKey } from '@/i18n';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { useTheme } from '@/theme/theme';
import { Radius, Type, type Palette } from '@/constants/tokens';

const FORMATS: { key: ImageFormat; label: TKey; icon: 'square-outline' | 'phone-portrait-outline' | 'phone-landscape-outline' }[] = [
  { key: 'square', label: 'imgFormatSquare', icon: 'square-outline' },
  { key: 'portrait', label: 'imgFormatPortrait', icon: 'phone-portrait-outline' },
  { key: 'landscape', label: 'imgFormatLandscape', icon: 'phone-landscape-outline' },
];

// Stil se dodaje opisu na engleskom (modeli ga tako najbolje razumiju).
const STYLES: { key: string; label: TKey; suffix: string }[] = [
  { key: 'cartoon', label: 'imgStyleCartoon', suffix: 'Style: colorful cartoon illustration.' },
  { key: 'photo', label: 'imgStylePhoto', suffix: 'Style: realistic photograph.' },
  { key: 'sketch', label: 'imgStyleSketch', suffix: 'Style: hand-drawn pencil sketch.' },
];

// Lokalni model je samo ime; cloud model ima prefiks provajdera.
interface ModelChoice {
  provider: ImageProvider | null;
  id: string;
  name: string;
}

// Jedna slika u galeriji: s telefona (cloud) ili sa servera (lokalni model).
type Item = { key: string; createdAt: number; prompt: string } & ({ phone: PhoneImage } | { server: GeneratedImage });

const phoneItem = (p: PhoneImage): Item => ({ key: `p${p.id}`, createdAt: p.createdAt, prompt: p.prompt, phone: p });
const serverItem = (s: GeneratedImage): Item => ({ key: `s${s.id}`, createdAt: s.createdAt, prompt: s.prompt, server: s });
const newestFirst = (list: Item[]) => [...list].sort((a, b) => b.createdAt - a.createdAt);

export default function ImagesScreen() {
  const toast = useToast();
  const { t } = useI18n();
  return (
    <ImageViewerProvider onResend={async () => toast.show(t('libResendHint'))} noFavorite>
      <ImagesContent />
    </ImageViewerProvider>
  );
}

function ImagesContent() {
  const router = useRouter();
  const drawer = useAppDrawer();
  const toast = useToast();
  const dialog = useDialog();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const settings = useSettingsStyles();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [choices, setChoices] = useState<ModelChoice[] | null>(null);
  const [groups, setGroups] = useState<CloudGroup[]>([]);
  const [tab, setTab] = useState<ModelTab>('cloud');
  const [model, setModel] = useState<string | null>(null);
  // Kad krene pravljenje, ekran se pomjeri do animacije.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [picker, setPicker] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [format, setFormat] = useState<ImageFormat>('square');
  const [style, setStyle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [images, setImages] = useState<Item[]>([]);

  const errorText = useCallback(
    (e: ImagesError) => {
      if (e.code === 'image_refused') return t('errImageRefused');
      if (e.code === 'image_local_error' || e.code === 'image_no_local') return t('errImageLocal');
      if (e.code === 'network') return t('testUnreachable');
      return t(errorKeyFor(e.code), { name: e.name ?? '', status: e.status ?? '-' });
    },
    [t]
  );

  const server = useCallback(async () => {
    const serverUrl = getServerUrl() ?? '';
    const token = await loadToken().catch(() => null);
    return serverUrl && token ? { serverUrl, token } : null;
  }, []);

  // Slike s telefona se vide i bez servera; serverske se dodaju kad je dostupan.
  const loadGallery = useCallback(async () => {
    const phone = (await listPhoneImages()).map(phoneItem);
    setImages(newestFirst(phone));
    const s = await server();
    if (!s) return;
    const res = await listImages(s.serverUrl, s.token);
    if (res.ok) setImages(newestFirst([...phone, ...res.value.map(serverItem)]));
  }, [server]);

  // Modeli: cloud iz uključenih veza (ne treba server), lokalni sa servera.
  const loadModels = useCallback(async () => {
    const found = await Promise.all(
      IMAGE_PROVIDERS.map(async (provider) => {
        const config = cloudConfig(provider);
        if ((await cloudState(config).catch(() => 'off')) !== 'on') return null;
        const key = await config.store.loadKey();
        if (!key) return null;
        const res = await fetchImageModels(provider, key);
        const names = Object.fromEntries(res.models.map((m) => [m.id, m.name]));
        const models = phoneCloudModels(res.models.map((m) => m.id), names, provider);
        return models.length > 0 ? { id: provider, name: config.name, models } : null;
      })
    );
    const cloud = found.filter((g): g is CloudGroup & { id: ImageProvider } => g !== null);
    const s = await server();
    const local = s ? await listLocalImageModels(s.serverUrl, s.token) : [];
    const all: ModelChoice[] = [
      ...local.map((id) => ({ provider: null, id, name: id })),
      ...cloud.flatMap((g) => g.models.map((m) => ({ provider: g.id, id: m.name, name: m.displayName ?? m.name }))),
    ];
    setGroups(cloud);
    setChoices(all);
    setModel((now) => (all.some((c) => c.id === now) ? now : (all[0]?.id ?? null)));
  }, [server]);

  useFocusEffect(
    useCallback(() => {
      void loadModels();
      void loadGallery();
    }, [loadModels, loadGallery])
  );

  const current = choices?.find((c) => c.id === model) ?? null;

  const generate = async () => {
    if (!current || prompt.trim() === '' || busy) return;
    Keyboard.dismiss();
    const suffix = STYLES.find((x) => x.key === style)?.suffix;
    const text = suffix ? `${prompt.trim()}\n${suffix}` : prompt.trim();
    setBusy(true);
    try {
      if (current.provider === null) {
        const s = await server();
        if (!s) return toast.show(t('serverNotConfigured'), 'error');
        const res = await generateLocalImage(s.serverUrl, s.token, { model: current.id, prompt: text, format });
        if (res.ok) setImages((list) => [serverItem(res.value), ...list]);
        else {
          toast.show(errorText(res.error), 'error');
          // Veza je možda prekinuta dok se slika pravila: server je ipak mogao sačuvati.
          void loadGallery();
        }
        return;
      }
      const key = await cloudConfig(current.provider).store.loadKey();
      if (!key) return toast.show(t('errCloudNoKey'), 'error');
      const modelId = current.id.slice(current.provider.length + 1);
      const res = await generateCloudImage(current.provider, key, { model: modelId, prompt: text, format });
      if (!res.ok) return toast.show(errorText(res.error), 'error');
      const saved = await addPhoneImage(res.value, current.id, text);
      setImages((list) => [phoneItem(saved), ...list]);
    } catch {
      toast.show(t('imgSaveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: Item) => {
    const ok = await dialog.confirm({
      title: t('imgDeleteTitle'),
      message: t('server' in item ? 'imgDeleteBody' : 'imgDeletePhoneBody'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!ok) return;
    try {
      if ('phone' in item) await deletePhoneImage(item.phone.id);
      else {
        const s = await server();
        if (!s) return;
        await deleteAttachment(s.serverUrl, s.token, item.server.id);
        await deleteLocalImage(item.server.id).catch(() => undefined);
      }
      setImages((list) => list.filter((i) => i.key !== item.key));
    } catch {
      toast.show(t('errorGeneric'), 'error');
    }
  };

  const tile = Math.floor((width - 32 - 8) / 2);
  const ready = current !== null && prompt.trim() !== '' && !busy;
  const openPicker = () => {
    setTab(current?.provider === null ? 'local' : 'cloud');
    setPicker(true);
  };
  const localChoices = (choices ?? []).filter((c) => c.provider === null);
  const select = (id: string) => {
    setModel(id);
    setPicker(false);
  };
  // Okvir animacije u omjeru izabranog formata.
  const frameWidth = format === 'landscape' ? width - 32 : Math.round((width - 32) * (format === 'square' ? 0.8 : 0.62));
  const frameHeight = Math.round(frameWidth * (format === 'square' ? 1 : format === 'portrait' ? 1.5 : 2 / 3));

  return (
    <KeyboardAvoidingView style={[settings.page, { paddingTop: top + 8 }]} behavior="padding">
      <View style={styles.header}>
        <RoundHeaderButton icon="menu" onPress={() => drawer.open()} label={t('navImages')} />
        <Text style={styles.title} numberOfLines={1}>{t('navImages')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 32, gap: 12 }}>
        <Pressable style={[styles.card, styles.modelRow]} onPress={openPicker} disabled={choices === null} accessibilityRole="button">
          {choices === null ? (
            <ActivityIndicator color={colors.textSecondary} />
          ) : current?.provider ? (
            <ProviderIcon icon={current.provider} size={20} color={colors.icon} />
          ) : (
            <Ionicons name="download-outline" size={20} color={colors.icon} />
          )}
          <Text style={styles.modelName} numberOfLines={1}>{choices === null ? t('connChecking') : (current?.name ?? t('imgChooseModel'))}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        </Pressable>

        <TextInput
          style={[styles.card, styles.input]}
          value={prompt}
          onChangeText={setPrompt}
          placeholder={t('imgPromptPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          multiline
          maxLength={3800}
        />

        <View style={styles.chips}>
          {FORMATS.map((f) => (
            <Pressable key={f.key} style={[styles.chip, format === f.key && styles.chipOn]} onPress={() => setFormat(f.key)} accessibilityRole="button">
              <Ionicons name={f.icon} size={15} color={format === f.key ? colors.accent : colors.textSecondary} />
              <Text style={[styles.chipText, format === f.key && styles.chipTextOn]}>{t(f.label)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.chips}>
          {STYLES.map((x) => (
            <Pressable key={x.key} style={[styles.chip, style === x.key && styles.chipOn]} onPress={() => setStyle(style === x.key ? null : x.key)} accessibilityRole="button">
              <Text style={[styles.chipText, style === x.key && styles.chipTextOn]}>{t(x.label)}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={[styles.button, !ready && styles.buttonOff]} onPress={() => void generate()} disabled={!ready} accessibilityRole="button">
          <Text style={styles.buttonText}>{t(busy ? 'imgGenerating' : 'imgGenerate')}</Text>
        </Pressable>
        {current?.provider ? <Text style={styles.hint}>{t('imgPaidHint')}</Text> : null}
        {busy ? (
          <View onLayout={(e) => scroll.current?.scrollTo({ y: e.nativeEvent.layout.y - 12, animated: true })}>
            <GeneratingCard width={frameWidth} height={frameHeight} label={t('imgGenerating')} />
          </View>
        ) : null}

        {images.length > 0 ? (
          <>
            <Text style={styles.section}>{t('imgYours')}</Text>
            <View style={styles.grid}>
              {images.map((item) => (
                <Tile key={item.key} item={item} size={tile} styles={styles} onLongPress={() => void remove(item)} />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>

      <CenteredDialog visible={picker} title={t('imgModel')} onClose={() => setPicker(false)}>
        <ModelTabs value={tab} onChange={setTab} />
        {tab === 'local' ? (
          localChoices.length === 0 ? (
            <Text style={styles.hint}>{t('imgNoLocalModels')}</Text>
          ) : (
            localChoices.map((c) => (
              <Pressable key={c.id} style={styles.option} onPress={() => select(c.id)} accessibilityRole="button">
                <ModelGlyph id={c.id} size={22} />
                <Text style={[styles.modelName, c.id === model && { color: colors.accent }]} numberOfLines={2}>{c.name}</Text>
                {c.id === model ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
              </Pressable>
            ))
          )
        ) : groups.length === 0 ? (
          <Pressable
            style={styles.card}
            onPress={() => {
              setPicker(false);
              router.push('/settings/connections');
            }}
            accessibilityRole="button">
            <Text style={styles.hint}>{t('imgNoModels')}</Text>
            <Text style={styles.link}>{t('navConnections')}</Text>
          </Pressable>
        ) : (
          <CloudModelList groups={groups} selected={model ?? undefined} onSelect={select} />
        )}
      </CenteredDialog>
    </KeyboardAvoidingView>
  );
}

// Sličica: dodir otvara pregled (preuzimanje u galeriju), dugo držanje briše.
function Tile({ item, size, styles, onLongPress }: { item: Item; size: number; styles: ImagesStyles; onLongPress: () => void }) {
  const viewer = useImageViewer();
  const serverUri = useLocalImage('server' in item ? item.server.id : undefined);
  const uri = 'phone' in item ? item.phone.uri : serverUri;
  return (
    <Pressable
      onPress={() => viewer.open('phone' in item ? { uri: item.phone.uri, name: item.phone.file } : item.server.id)}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="imagebutton"
      accessibilityLabel={item.prompt}>
      {uri ? <Image source={{ uri }} style={[styles.tile, { width: size, height: size }]} /> : <View style={[styles.tile, { width: size, height: size }]} />}
    </Pressable>
  );
}

type ImagesStyles = ReturnType<typeof makeStyles>;

function makeStyles(c: Palette) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
    title: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', color: c.text },
    headerSpacer: { width: 44 },
    card: { backgroundColor: c.surfaceHigh, borderRadius: Radius.card, padding: 14, gap: 6 },
    modelRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    modelName: { flex: 1, color: c.text, fontSize: Type.body },
    input: { minHeight: 110, color: c.text, fontSize: Type.body, textAlignVertical: 'top' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.pill, backgroundColor: c.surfaceHigh },
    chipOn: { borderWidth: 1, borderColor: c.accent },
    chipText: { color: c.textSecondary, fontSize: Type.small },
    chipTextOn: { color: c.text },
    button: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, height: 50, borderRadius: Radius.pill, backgroundColor: c.accent },
    buttonOff: { opacity: 0.45 },
    buttonText: { color: '#fff', fontSize: Type.body, fontWeight: '600' },
    hint: { color: c.textSecondary, fontSize: Type.small, textAlign: 'center' },
    link: { color: c.accent, fontSize: Type.body, textAlign: 'center', fontWeight: '600' },
    section: { color: c.text, fontSize: Type.body, fontWeight: '700', marginTop: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { borderRadius: 14, backgroundColor: c.surfaceHigh },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 4 },
  });
}
