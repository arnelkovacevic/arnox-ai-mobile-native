// Ekran razgovora u stilu screenshota: gornja traka (meni, naslov razgovora s izborom, brojač tokena,
// novi chat), poruke s akcijama (kopiraj, ponovo generiši, obriši, još), donji unos i red sa
// pretragom/alatima (uskoro) i nazivom modela. Dugi pritisak na korisničku poruku: uredi, obriši, riavvolgi.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layout, Type, Radius, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import type { Message } from '@/utils/interfaces';
import type { AttachmentRow, MessageMeta } from '@/db/conversations';
import { useChat } from '@/chat/use-chat';
import { conversationToMarkdown } from '@/chat/export';
import { ChatMessage } from '@/components/chat-message';
import { useSpeech, type SpeakProblem } from '@/speech/use-speech';
import { PlanetMark } from '@/components/intro-planet';
import { ImageViewerProvider } from '@/components/image-viewer';
import { EdgeGlow } from '@/components/edge-glow';
import { useAppDrawer } from '@/components/app-drawer';
import { StatusLine } from '@/components/status-line';
import { ToolDetailProvider, ToolUsedRows } from '@/components/tool-used-rows';
import { SourcesProvider } from '@/components/sources-sheet';
import { statusTextKey } from '@/chat/status-state';
import { ThinkingBlock } from '@/components/thinking-block';
import { MessageDetails } from '@/components/message-details';
import { MessageMenu, type MessageMenuItem } from '@/components/message-menu';
import { MessageInput } from '@/components/message-input';
import { PlusSheet } from '@/components/plus-sheet';
import { getToolSettings, type ToolSettings } from '@/api/tools';
import { lockedToolsFromSettings } from '@/chat/tools-state';
import { getServerUrl, getToolSettingsCache, setToolSettingsCache } from '@/storage/settings';
import { loadToken } from '@/storage/token';

import { AttachmentStrip } from '@/components/attachment-strip';
import { isPickInFlight, pickDocument } from '@/attachments/pickAttachment';
import { checkPickedFile } from '@/chat/attachments-state';
import { ModelSheet } from '@/components/model-sheet';
import { useActionSheet, useDialog, useToast } from '@/components/overlays';
import { ToolBadge, ToolCard } from '@/components/tool-confirm';
import { describeTool, type ConfirmRow } from '@/chat/tool-confirm';
import { useTheme } from '@/theme/theme';
import { BlurView } from 'expo-blur';

// Čitanje keša postavki alata (ako je oštećen, ignoriše se).
function readToolSettingsCache(): ToolSettings | null {
  const raw = getToolSettingsCache();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ToolSettings;
  } catch {
    return null;
  }
}



interface Props {
  chatId: number | null;
  // Projekat za novi razgovor (null: bez projekta).
  projectId?: number | null;
}

export function ChatScreen({ chatId, projectId = null }: Props) {
  const router = useRouter();
  const drawer = useAppDrawer();
  const toast = useToast();
  const dialog = useDialog();
  const sheet = useActionSheet();
  const { t, tList, lang } = useI18n();
  const { top } = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const listRef = useRef<FlatList<Message>>(null);

  const [draft, setDraft] = useState('');
  const [showJump, setShowJump] = useState(false);

  // Prikačenje poslane poruke: pri slanju se pamti da treba prikačiti korisnikovu poruku na vrh.
  // Dok odgovor raste ispod nje, lista se ne skroluje na dno; tek kad zadnji red dođe blizu polja za unos, prati se opet.
  const pendingPinRef = useRef(false);
  const pinnedRef = useRef(false);
  const viewportRef = useRef(0);
  const offsetRef = useRef(0);
  const AUTO_FOLLOW_GAP = 24;
  // Prazan prostor na dnu liste dok je poruka prikačena: bez njega lista ne može da pomjeri poruku na vrh.
  // Ukida se kad zadnji red odgovora dođe do polja za unos.
  const [spacerOn, setSpacerOnState] = useState(false);
  const spacerRef = useRef(false);
  const [viewportH, setViewportH] = useState(0);
  const setSpacer = (on: boolean) => {
    spacerRef.current = on;
    setSpacerOnState(on);
  };
  // Pozicioniranje poruke: tek kad se završi, računa se praćenje. Ako korisnik skroluje gore, praćenje se gasi.
  const pinSettledRef = useRef(false);
  const pinnedOffsetRef = useRef(0);
  const followOffRef = useRef(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Kad se otvori tastatura, posljednja poruka mora ostati iznad nje (osim dok je poruka prikačena na vrh).
  // Pri otvaranju i zatvaranju tastature zadnje poruke ostaju iznad polja za unos (osim dok je poruka prikačena).
  useEffect(() => {
    const onKeyboard = () => {
      if (!spacerRef.current) listRef.current?.scrollToEnd({ animated: true });
    };
    const show = Keyboard.addListener('keyboardDidShow', onKeyboard);
    const hide = Keyboard.addListener('keyboardDidHide', onKeyboard);
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);


  const jumpToEnd = () => {
    listRef.current?.scrollToEnd({ animated: true });
    setShowJump(false);
  };
  const [editingId, setEditingId] = useState<number | null>(null);
  const [details, setDetails] = useState<MessageMeta | null>(null);
  // Izbornik poruke (tri tačkice): zaglavlje, tačka dodira i stavke.
  // Objašnjenje za odgovor koji nije potvrđen izvorom (ikonica uz akcije).
  const [uncitedAt, setUncitedAt] = useState<{ x: number; y: number } | null>(null);
  const [msgMenu, setMsgMenu] = useState<{ header: string | null; anchor: { x: number; y: number }; items: MessageMenuItem[] } | null>(null);

  const onChatCreated = useCallback((id: number) => router.replace(`/chat/${id}`), [router]);
  const onNotice = useCallback((message: string, kind: 'info' | 'error') => toast.show(message, kind), [toast]);

  // Potvrda za alat koji traži odobrenje (naš dijalog).
  const onConfirmRequest = useCallback(
    (name: string, args: unknown, preview?: Record<string, string | boolean>) => {
      // Svi alati imaju isti prozor: pločica alata i čitljivi podaci (za web: upit ili adresa koja ide van uređaja).
      const view = describeTool(name, args, lang, preview);
      const row = (r: ConfirmRow) => ({
        icon: r.icon,
        label: r.labelKey ? t(r.labelKey as TKey) : (r.label ?? ''),
        value: r.valueKey ? t(r.valueKey as TKey) : (r.value ?? ''),
      });
      // Nepoznat alat nema prevedeno ime, pa opis navodi njegov identifikator.
      const known = view.titleKey !== 'toolConfirmTitle';
      return dialog.confirm({
        header: <ToolBadge kind={view.kind} />,
        title: t(view.titleKey as TKey),
        message: known ? t(view.bodyKey as TKey) : t('toolConfirmBody', { name }),
        content: <ToolCard headline={view.headline ? row(view.headline) : null} rows={view.rows.map(row)} />,
        confirmText: t('toolConfirmApprove'),
        cancelText: t('toolConfirmDeny'),
        destructive: view.destructive,
      });
    },
    [dialog, t, lang]
  );

  const chat = useChat({ chatId, projectId, onChatCreated, onNotice, onConfirmRequest });
  // Čitanje odgovora naglas. Staje pri novom odgovoru, promjeni razgovora i izlasku s ekrana.
  const onSpeechProblem = useCallback(
    (problem: SpeakProblem) => onNotice(t(problem === 'no_voice' ? 'errNoVoice' : 'errSpeak'), 'error'),
    [onNotice, t]
  );
  const speech = useSpeech(lang, onSpeechProblem);
  const stopSpeech = speech.stop;

  // Dodavanje priloga: PDF, CSV ili XLSX, do 10 MB. Prilog pripada razgovoru (ne novom, još neposlanom).
  // Izbor se ne otvara iznad otvorenog prozora, dok je aplikacija u pozadini, niti dok je prethodni izbor u toku.
  const pickAttachment = async () => {
    if (chatId === null) {
      toast.show(t('attachNoChat'));
      return;
    }
    if (drawer.isOpen() || modelOpen || details !== null || msgMenu !== null || uncitedAt !== null) {
      toast.show(t('attachCloseFirst'));
      return;
    }
    if (AppState.currentState !== 'active') return;
    if (isPickInFlight()) {
      toast.show(t('attachPickBusy'));
      return;
    }
    const outcome = await pickDocument();
    if (outcome.status === 'busy') {
      toast.show(t('attachPickBusy'));
      return;
    }
    if (outcome.status === 'error') {
      toast.show(t('attachPickError'), 'error');
      return;
    }
    if (outcome.status === 'canceled') return;
    const { file } = outcome;
    const check = checkPickedFile(file.mimeType, file.size);
    if (!check.ok) {
      toast.show(t(check.reason === 'size' ? 'attachErrTooLarge' : 'attachErrType'), 'error');
      return;
    }
    await chat.attachFile({ uri: file.uri, name: file.name, mimeType: file.mimeType });
  };

  // Slika iz galerije ili kamere (ista provjera stanja kao za dokument).
  const pickImage = async (source: 'gallery' | 'camera') => {
    if (chatId === null) {
      toast.show(t('attachNoChat'));
      return;
    }
    if (drawer.isOpen() || modelOpen || details !== null || msgMenu !== null || uncitedAt !== null) {
      toast.show(t('attachCloseFirst'));
      return;
    }
    if (AppState.currentState !== 'active') return;
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          toast.show(t('attachCameraDenied'), 'error');
          return;
        }
      }
      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 1,
              preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
            });
      if (res.canceled || res.assets.length === 0) return;
      const asset = res.assets[0];
      await chat.attachImage({ uri: asset.uri, width: asset.width, height: asset.height });
    } catch {
      toast.show(t('attachPickError'), 'error');
    }
  };

  const removeAttachment = (row: AttachmentRow) => {
    void (async () => {
      const ok = await dialog.confirm({
        title: t('attachRemoveTitle'),
        message: t('attachRemoveBody'),
        confirmText: t('delete'),
        cancelText: t('cancel'),
      });
      if (ok) await chat.removeAttachment(row);
    })();
  };
  const { title, messages, phase, streamText, model, contextTokens, contextBudget, thinking, supportsThinking, toolsEnabled, supportsTools, liveTools, toolsOff, thinkText, status } = chat;

  // Čim se poslana poruka pojavi u listi, skroluje se na vrh ekrana.
  useEffect(() => {
    if (!pendingPinRef.current) return;
    const index = messages.map((m) => m.role).lastIndexOf('user');
    if (index < 0) return;
    pendingPinRef.current = false;
    pinnedRef.current = true;
    // Poruka se postavlja u gornju trećinu ekrana (ne na sam vrh).
    pinSettledRef.current = false;
    followOffRef.current = false;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      pinnedOffsetRef.current = offsetRef.current;
      pinSettledRef.current = true;
    }, 700);
  }, [messages]);
  const { attachments, attaching, attachmentsOff } = chat;
  const [plusOpen, setPlusOpen] = useState(false);
  // Postavke alata (Postavke → Alati) zaključavaju prekidače u meniju. Keš radi i bez veze; osvježava se pri otvaranju.
  const [toolSettings, setToolSettings] = useState<ToolSettings | null>(() => readToolSettingsCache());
  useEffect(() => {
    if (!plusOpen) return;
    let active = true;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        const s = await getToolSettings(url, token);
        setToolSettingsCache(JSON.stringify(s));
        if (active) setToolSettings(s);
      } catch {
        // Bez veze ostaje keš.
      }
    })();
    return () => {
      active = false;
    };
  }, [plusOpen]);
  const [modelOpen, setModelOpen] = useState(false);
  const busy = phase !== 'idle';
  useEffect(() => {
    stopSpeech();
  }, [busy, chatId, stopSpeech]);
  // Dok se postojeći razgovor učitava, nema "prazno stanje" (inače bi se nakratko pokazao novi chat).
  const loading = !chat.ready;
  const empty = !loading && messages.length === 0 && !busy;
  const lastBotId = [...messages].reverse().find((m) => m.role === 'bot')?.id;
  const labels = { user: t('chatUserLabel'), assistant: t('chatAssistantLabel') };

  const openMenu = () => {
    drawer.open();
  };

  const copyText = async (text: string) => {
    await Clipboard.setStringAsync(text);
    toast.show(t('chatCopied'));
  };

  // Dijeljenje: native share sheet; na webu se kopira.
  const shareOrCopy = async (text: string, doneMessage: string) => {
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(text);
      toast.show(doneMessage);
      return;
    }
    await Share.share({ message: text }).catch(() => undefined);
  };

  const exportConversation = () => {
    const md = conversationToMarkdown(title, messages, labels);
    return shareOrCopy(md, t('exportCopied'));
  };

  const startEdit = (message: Message) => {
    if (message.id === undefined) return;
    setEditingId(message.id);
    setDraft(message.content);
  };

  // Korisnička poruka: izbornik kao kod odgovora (zamućenje, ikone). Modifica, riavvolgi, elimina (crveno, dolje).
  const onUserLongPress = (message: Message, anchor: { x: number; y: number }) => {
    if (message.id === undefined) return;
    const id = message.id;
    const close = (fn: () => void) => () => {
      setMsgMenu(null);
      fn();
    };
    const items: MessageMenuItem[] = [
      { key: 'edit', label: t('actEdit'), icon: 'create-outline', onPress: close(() => startEdit(message)) },
      {
        key: 'rewind',
        label: t('actRewind'),
        icon: 'arrow-undo-outline',
        onPress: close(() => {
          void chat.rewind(id).then((text) => {
            if (text !== null) {
              setEditingId(null);
              setDraft(text);
            }
          });
        }),
      },
      { key: 'delete', label: t('actDelete'), icon: 'trash-outline', destructive: true, onPress: close(() => void confirmDeleteMessage(id)) },
    ];
    setMsgMenu({ header: messageHeader(message), anchor, items });
  };

  // Akcije ispod odgovora modela.
  const onBotCopy = (message: Message) => void copyText(message.content);
  const onBotSpeak = (message: Message) => void speech.toggle(String(message.id), message.content);
  const onBotRegenerate = () => void chat.regenerate();
  // Brisanje poruke uvijek traži potvrdu.
  const confirmDeleteMessage = async (id: number) => {
    const ok = await dialog.confirm({
      title: t('deleteMessageTitle'),
      message: t('deleteMessageBody'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (ok) void chat.removeOne(id);
  };
  const onBotDelete = (message: Message) => {
    if (message.id !== undefined) void confirmDeleteMessage(message.id);
  };
  // Stavke izbornika. Riprova i pretraga na webu rade na zadnjem odgovoru (njega regeneriše aplikacija).
  const menuItemsFor = (message: Message, isLast: boolean): MessageMenuItem[] => {
    const items: MessageMenuItem[] = [];
    const meta = message.meta;
    if (meta) items.push({ key: 'details', label: t('actDetails'), icon: 'information-circle-outline', onPress: () => setDetails(meta) });
    items.push({ key: 'export', label: t('actExport'), icon: 'download-outline', onPress: () => void exportConversation() });
    if (isLast) {
      items.push({ key: 'retry', label: t('actRetry'), icon: 'refresh-outline', onPress: () => void chat.regenerate() });
      items.push({ key: 'web', label: t('actSearchWeb'), icon: 'globe-outline', onPress: () => void chat.regenerate({ web: 'always' }) });
    }
    return items;
  };
  // Zaglavlje izbornika: "Danas, 8:30" ili datum i vrijeme. Bez vremena (stare poruke) zaglavlja nema.
  const messageHeader = (message: Message): string | null => {
    if (!message.createdAt) return null;
    const d = new Date(message.createdAt);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay ? `${t('sectionToday')}, ${hh}:${mm}` : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}., ${hh}:${mm}`;
  };

  const onBotMore = (message: Message, anchor: { x: number; y: number }) => {
    const close = (fn: () => void) => () => {
      setMsgMenu(null);
      fn();
    };
    const items = menuItemsFor(message, message.id === lastBotId).map((i) => ({ ...i, onPress: close(i.onPress) }));
    setMsgMenu({ header: messageHeader(message), anchor, items });
  };

  const onSend = () => {
    // Dok se prilog obrađuje, poruka ostaje u polju i šalje se kad korisnik ponovo pošalje.
    if (chat.attaching) {
      toast.show(t('attachStillProcessing'));
      return;
    }
    // Prilog uz poruku, a alat za priloge je isključen: model ga neće moći pročitati. Korisnik se obavještava.
    if (attachments.length > 0 && attachmentsOff) toast.show(t('attachToolOff'), 'error');
    const text = draft;
    setDraft('');
    // Po slanju tastatura se zatvara (odgovor se čita sa ekrana, a ne uz tastaturu).
    Keyboard.dismiss();
    // Prikačenje odmah pri slanju: zatvaranje tastature mijenja visinu liste, pa ne smije da pokrene skrolovanje na dno.
    pendingPinRef.current = true;
    pinnedRef.current = true;
    setSpacer(true);
    if (editingId !== null) {
      const id = editingId;
      setEditingId(null);
      void chat.edit(id, text);
    } else {
      void chat.send(text);
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft('');
  };

  const openPrompt = async () => {
    const value = await dialog.prompt({
      title: t('systemPromptTitle'),
      message: t('systemPromptMessage'),
      initialValue: chat.systemPrompt,
      placeholder: t('systemPromptPlaceholder'),
      confirmText: t('save'),
      cancelText: t('cancel'),
    });
    if (value === null) return;
    void chat.setPrompt(value);
  };

  const renameChat = async () => {
    const name = await dialog.prompt({
      title: t('renameTitle'),
      message: t('renamePrompt'),
      initialValue: title,
      confirmText: t('save'),
      cancelText: t('cancel'),
    });
    if (!name) return;
    await chat.rename(name);
  };

  // Izbornik razgovora (klik na naslov).
  const openChatOptions = () => {
    sheet.show({
      title,
      cancelText: t('cancel'),
      items: [
        { label: t('actRename'), onPress: () => void renameChat() },
        { label: t('systemPromptItem'), onPress: () => void openPrompt() },
        { label: t('actExport'), onPress: () => void exportConversation() },
      ],
    });
  };

  // Dok nema teksta odgovora: statusna linija (kategorija posla). Čim stigne prvi tekst, linija nestaje.
  // Alati se ne prikazuju u chatu (naziv, argumenti i rezultat ostaju samo u podacima).
  // Korišteni alati ostaju iznad odgovora (red "Korišteno: …", klik otvara detalje).
  const footer = busy ? (
    <View>
      <ToolUsedRows tools={liveTools} />
      {streamText.length === 0 ? (
        <View>
          {thinkText ? <ThinkingBlock text={thinkText} live /> : null}
          <StatusLine text={t(statusTextKey(status))} tool={status?.kind === 'tool'} />
        </View>
      ) : (
        <View>
          <ThinkingBlock text={thinkText} live />
          <ChatMessage message={{ role: 'bot', content: streamText }} />
        </View>
      )}
    </View>
  ) : null;

  return (
    <SourcesProvider>
    <ToolDetailProvider>
    <ImageViewerProvider onResend={(data) => chat.attachBase64(data)}>
    <View style={styles.page}>
      <View style={[styles.topBar, { paddingTop: top + 6 }]}>
        <GlassIconButton onPress={openMenu} label={t('chats')} icon="menu" />

        <Pressable style={styles.titlePill} onPress={openChatOptions} disabled={chatId === null && messages.length === 0}>
          <Text style={styles.titleText} numberOfLines={1}>
            {title || t('newChat')}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
        </Pressable>

        <View style={styles.topRight}>
          <Text style={styles.tokens}>{t('contextIndicator', { used: String(contextTokens), budget: String(contextBudget) })}</Text>
          <GlassIconButton onPress={() => router.push('/new')} label={t('newChat')} icon="create-outline" />
        </View>
      </View>

      {empty ? <EdgeGlow /> : null}
      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.textSecondary} />
        </View>
      ) : empty ? (
        // ScrollView: kad se otvori tastatura prostor se smanji, pa se sadržaj skroluje
        // umjesto da izađe gore pod naslov (naziv chata).
        <ScrollView
          style={styles.greetingScroll}
          contentContainerStyle={styles.greetingWrap}
          keyboardShouldPersistTaps="handled">
          <PlanetMark scale={0.45} />
          <Text style={styles.greeting}>{t('greeting')}</Text>
          <View style={styles.suggestions}>
            {tList('suggestions').map((s) => (
              <Pressable key={s} style={styles.suggestion} onPress={() => setDraft(s)}>
                <Text style={styles.suggestionText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.list}
          data={messages}
          renderItem={({ item, index }) => (
            <ChatMessage
              message={item}
              isLastBot={item.role === 'bot' && item.id === lastBotId}
              onLongPress={onUserLongPress}
              onCopy={onBotCopy}
              onSpeak={onBotSpeak}
              speaking={item.id !== undefined && speech.speakingKey === String(item.id)}
              onRegenerate={onBotRegenerate}
              onDelete={onBotDelete}
              onMore={onBotMore}
              onUncited={(anchor) => setUncitedAt(anchor)}
              onDetails={(m) => {
                if (m.meta) setDetails(m.meta);
              }}
            />
          )}
          keyExtractor={(item, index) => String(item.id ?? `local-${index}`)}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="on-drag"
          ListFooterComponent={
            <>
              {footer}
              {spacerOn ? <View style={{ height: viewportH }} /> : null}
            </>
          }
          onLayout={(e) => {
            viewportRef.current = e.nativeEvent.layout.height;
            setViewportH(e.nativeEvent.layout.height);
          }}
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
          }}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            offsetRef.current = contentOffset.y;
            // Korisnik je skrolovao gore od prikačene poruke: praćenje se gasi, a prostor ostaje da može slobodno skrolovati.
            if (spacerRef.current && pinSettledRef.current && contentOffset.y < pinnedOffsetRef.current - 40) {
              followOffRef.current = true;
            }
            // Dok je poruka prikačena, ne može se skrolovati dalje od njene pozicije (da poruka ne ode iz gornje trećine).
            if (spacerRef.current && pinSettledRef.current && contentOffset.y > pinnedOffsetRef.current + 4) {
              listRef.current?.scrollToOffset({ offset: pinnedOffsetRef.current, animated: false });
            }
            // Strelica za dno se prikazuje samo kad ispod vidljivog dijela ima sadržaja (bez praznog prostora na dnu).
            const contentWithoutSpacer = contentSize.height - (spacerRef.current ? viewportRef.current : 0);
            const distance = contentWithoutSpacer - (contentOffset.y + layoutMeasurement.height);
            setShowJump(distance > 120);
          }}
          scrollEventThrottle={64}
          onContentSizeChange={(_w, h) => {
            if (spacerRef.current) {
              // Dok se poruka pozicionira ili korisnik skroluje gore, praćenje miruje.
              if (!pinSettledRef.current || followOffRef.current) return;
              // Odgovor se ispisuje ispod prikačene poruke (u prostor na dnu). Kad zadnji red dođe do polja za unos,
              // prostor se ukida i lista se prati na dno kao i prije.
              const replyBottom = h - viewportRef.current;
              if (replyBottom > offsetRef.current + viewportRef.current - AUTO_FOLLOW_GAP) {
                pinnedRef.current = false;
                setSpacer(false);
                listRef.current?.scrollToEnd({ animated: true });
              }
              return;
            }
            if (!showJump) listRef.current?.scrollToEnd({ animated: true });
          }}
        />
      )}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Dugme za dno: visina 0, pa se "bottom" računa od vrha unosa (iznad polja za poruku). */}
        <View style={styles.jumpAnchor}>
          {showJump && !empty ? (
            <Pressable style={styles.jump} onPress={jumpToEnd} accessibilityLabel="scroll-down">
              <BlurView intensity={40} tint={scheme === 'dark' ? 'dark' : 'light'} style={styles.jumpBlur}>
                <Ionicons name="arrow-down" size={18} color={colors.text} />
              </BlurView>
            </Pressable>
          ) : null}
        </View>
        <AttachmentStrip
          items={attachments}
          attaching={attaching}
          modelCannotSee={attachmentsOff}
          onRemove={removeAttachment}
        />
        <MessageInput
          value={draft}
          onChangeText={setDraft}
          onSend={onSend}
          onStop={chat.stop}
          busy={busy}
          editing={editingId !== null}
          onCancelEdit={cancelEdit}
          model={model}
          onPlus={() => setPlusOpen(true)}
          onModel={() => setModelOpen(true)}
        />
      </KeyboardAvoidingView>

      {details ? <MessageDetails meta={details} onClose={() => setDetails(null)} /> : null}
      {uncitedAt ? (
        <MessageMenu header={t('webUncitedInfo')} anchor={uncitedAt} items={[]} onClose={() => setUncitedAt(null)} />
      ) : null}
      {msgMenu ? (
        <MessageMenu header={msgMenu.header} anchor={msgMenu.anchor} items={msgMenu.items} onClose={() => setMsgMenu(null)} />
      ) : null}
      <PlusSheet
        visible={plusOpen}
        onClose={() => setPlusOpen(false)}
        masterOn={toolsEnabled}
        supportsTools={supportsTools}
        toolsOff={toolsOff}
        onMaster={(on) => void chat.setTools(on)}
        onTool={(key, on) => void chat.setToolOn(key, on)}
        webMode={chat.webMode}
        onWebMode={(mode) => void chat.setWebMode(mode)}
        attachmentCount={attachments.length}
        locked={lockedToolsFromSettings(toolSettings)}
        webAccess={toolSettings?.web_access ?? 'ask'}
        onAddFile={() => {
          setPlusOpen(false);
          void pickAttachment();
        }}
        onAddGallery={() => {
          setPlusOpen(false);
          void pickImage('gallery');
        }}
        onAddCamera={() => {
          setPlusOpen(false);
          void pickImage('camera');
        }}
      />
      <ModelSheet
        visible={modelOpen}
        onClose={() => setModelOpen(false)}
        model={model}
        supportsThinking={supportsThinking}
        thinking={thinking}
        onSelectModel={(name) => void chat.setModel(name)}
        onThinking={(on) => void chat.setThinking(on)}
      />
    </View>
    </ImageViewerProvider>
    </ToolDetailProvider>
    </SourcesProvider>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    page: {
      // Bez pozadine: boju daje glavni ekran u bočnom meniju (components/app-drawer.tsx), pa se pri otvorenom meniju vidi siva.
      flex: 1,
      backgroundColor: 'transparent',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingBottom: 8,
      gap: 8,
    },
    glassButton: {
      width: Layout.iconButton,
      height: Layout.iconButton,
      borderRadius: Layout.iconButton / 2,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    titlePill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: Layout.iconButton,
      paddingHorizontal: 12,
      maxWidth: '60%',
    },
    titleText: {
      fontSize: Type.body,
      fontWeight: '600',
      color: c.text,
      flexShrink: 1,
    },
    topRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    tokens: {
      color: c.textSecondary,
      fontSize: Type.small,
      fontVariant: ['tabular-nums'],
    },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    greetingScroll: {
      flex: 1,
    },
    greetingWrap: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 14,
      paddingBottom: 90,
      paddingHorizontal: 16,
    },
    greeting: {
      fontSize: 22,
      fontWeight: '600',
      color: c.text,
    },
    suggestions: {
      alignSelf: 'stretch',
      gap: 10,
      marginTop: 8,
    },
    suggestion: {
      backgroundColor: c.surface,
      borderRadius: Radius.card,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    suggestionText: {
      color: c.text,
      fontSize: Type.body,
    },
    list: {
      flex: 1,
    },
    jumpAnchor: {
      height: 0,
      zIndex: 5,
    },
    jump: {
      // Sredina ekrana: lijeva ivica na pola širine, pa se vrati za pola širine dugmeta (40 px).
      position: 'absolute',
      left: '50%',
      marginLeft: -20,
      bottom: 12,
      borderRadius: 20,
      overflow: 'hidden',
    },
    jumpBlur: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    listContent: {
      paddingTop: 16,
      paddingBottom: 16,
    },
    thinking: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    thinkingText: {
      color: c.textSecondary,
      fontSize: Type.body,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 2,
    },
    chips: {
      flexDirection: 'row',
      gap: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    chipText: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    switch: {
      transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }],
      marginLeft: 2,
    },
    modelPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '50%',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radius.pill,
      backgroundColor: c.surface,
    },
    modelText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '500',
    },
  });
}

// Okruglo stakleno dugme u gornjoj traci (blur pozadina, tanka ivica).
function GlassIconButton({ onPress, label, icon }: { onPress: () => void; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable style={styles.glassButton} onPress={onPress} accessibilityLabel={label}>
      <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Ionicons name={icon} size={22} color={colors.icon} />
    </Pressable>
  );
}
