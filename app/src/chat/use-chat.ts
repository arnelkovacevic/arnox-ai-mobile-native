// Hook za razgovor. Čuva poruke (sa ID-jevima iz baze), šalje ih serveru, prikazuje tokene dok stižu,
// i nudi: regeneraciju zadnjeg odgovora, uređivanje korisničke poruke, izbor modela i sistemski prompt
// po razgovoru. Stop prekida zahtjev. Greške idu preko onNotice (Toast), nikad Alert.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getConversationJob, getRemoteMessages } from '@/api/history';
import { resolveConversationJobView } from '@/chat/job-view';
import { ChatError, respondToolConfirm, stopChatJob, streamChat, type ChatTurn, type DoneMeta, type SourceItem, type SourcesEvent, type ToolCallEvent, type ToolResultEvent } from '@/api/chat';
import { useSQLiteContext } from '@/db';
import {
  addMessage,
  createConversation,
  deleteMessage,
  rewindFrom,
  deleteMessagesAfter,
  getConversation,
  getMessages,
  makeTitle,
  renameConversation,
  addToolEvents,
  addSources,
  listToolEventsByConversation,
  listSourcesByConversation,
  setConversationWebMode,
  setConversationModel,
  setAutoTitle,
  addAttachment,
  deleteAttachmentRow,
  linkPendingAttachments,
  listAttachments,
  listAttachmentsByConversation,
  getConversationUuid,
  updateSyncedMessageContent,
  getLastUserMessageUuid,
  getMessageUuid,
  type AttachmentRow,
  type WebMode,
  type MessageMeta,

  setConversationThinking,
  setToolsEnabled,
  setToolsOff,
  setSystemPrompt,
  updateMessageContent,
} from '@/db/conversations';
import { fetchModels, serverReachable } from '@/api/models';
import { cloudProvider, cloudUpstream, OpenRouterChatError, streamOpenRouter } from '@/api/openrouter-chat';
import { loadToken } from '@/storage/token';
import { imageFileName } from '@/attachments/image-name';
import { getModel, getServerUrl } from '@/storage/settings';
import { useI18n } from '@/i18n';
import type { Message, ToolView } from '@/utils/interfaces';
import { buildHistory, errorKeyFor } from './history';
import { cloudErrorCode } from './cloud-error';
import { cloudState } from './phone-cloud';
import { cloudConfig } from '@/connections/cloud-config';
import { buildRequestInfo, editTarget, regenerateTarget, type PlainMessage } from './plan';
import { CONTEXT_BUDGET_TOKENS, keptHistoryTokens } from './context';
import { hapticDone, hapticStop } from '@/platform/feedback';
import { attachmentsSentToModel, buildToolRequest, defaultMasterOn, webNote } from './tools-state';
import { newUuid } from '@/sync/uuid';
import { syncConversationUpdate } from './sync';
import { notifyConversationsChanged } from './conversationsStore';
import { autoTitleFrom } from './auto-title';
import { enqueueSync } from '@/db/sync-pending';
import { markMessagesSynced } from '@/db/conversations';
import { getConversationProjectId, getProject, setConversationProject } from '@/db/projects';
import { loadAccount } from '@/storage/account';
import { syncBeforeStream } from '@/sync/engine';
import { attachErrorText } from './attachments-state';
import type { StatusState } from '@/chat/status-state';
import { deleteAttachment, uploadAttachment, uploadImage, type PickedFile } from '@/api/attachments';
import { IMAGE_MAX_BYTES, base64Bytes, prepareImage } from '@/attachments/prepare-image';
import { deleteLocalImage, loadImageBase64, saveLocalImage } from '@/attachments/image-files';
import { imagesAfterMessage, imagesOfMessages, purgeImagesNow } from '@/attachments/image-cleanup';

export type ChatPhase = 'idle' | 'thinking' | 'streaming';

interface Options {
  chatId: number | null;
  // Projekat za novi razgovor (iz /new?project=ID). Za postojeći razgovor čita se iz baze.
  projectId?: number | null;
  onChatCreated: (id: number) => void;
  onNotice: (message: string, kind: 'info' | 'error') => void;
  // Potvrda za alat koji to traži (odgovara korisnik).
  onConfirmRequest?: (name: string, args: unknown, preview?: Record<string, string | boolean>) => Promise<boolean>;
}

export function useChat({ chatId, projectId = null, onChatCreated, onNotice, onConfirmRequest }: Options) {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [messages, setMessages] = useState<Message[]>([]);
  // Povećava se kad sadržaj poruka sa servera promijeni lokalnu bazu (lista se ponovo učitava).
  const [reloadTick, setReloadTick] = useState(0);
  const [phase, setPhase] = useState<ChatPhase>('idle');
  const [streamText, setStreamText] = useState('');
  const [model, setModelState] = useState<string>(() => getModel());
  const [systemPrompt, setSystemPromptState] = useState('');
  const [title, setTitle] = useState('');
  const [thinking, setThinkingState] = useState(false);
  const [supportsThinking, setSupportsThinking] = useState(false);
  const [toolsEnabled, setToolsEnabledState] = useState(false);
  const [supportsTools, setSupportsTools] = useState(false);
  const [toolsOff, setToolsOffState] = useState<string[]>([]);
  const [liveTools, setLiveTools] = useState<ToolView[]>([]);
  const [thinkText, setThinkText] = useState('');
  // Statusna linija (kategorija posla, bez naziva alata). Briše se prvim tekstualnim tokenom.
  const [status, setStatus] = useState<StatusState | null>(null);
  // Razgovor čiji su poruke učitane iz baze. Dok nije učitan, ekran pokazuje učitavanje (ne prazan chat).
  const [loadedFor, setLoadedFor] = useState<number | null>(null);

  // Id aktivnog posla na serveru i vjerodajnice za zaustavljanje.
  const jobIdRef = useRef<string | null>(null);
  const credsRef = useRef<{ serverUrl: string; token: string } | null>(null);
  const [webMode, setWebModeState] = useState<WebMode>('off');
  const [attachments, setAttachments] = useState<AttachmentRow[]>([]);
  const [attaching, setAttaching] = useState(false);
  const attachmentsRef = useRef<AttachmentRow[]>([]);

  const chatIdRef = useRef<number | null>(chatId);
  const modelRef = useRef<string>(model);
  const systemRef = useRef<string>('');
  // Projekat razgovora (null: bez projekta). Upute projekta se čitaju pri svakom zahtjevu, pa izmjena važi odmah.
  const projectRef = useRef<number | null>(projectId);
  const messagesRef = useRef<Message[]>(messages);
  const phaseRef = useRef<ChatPhase>('idle');
  const abortRef = useRef<AbortController | null>(null);
  const thinkingRef = useRef(false);
  const supportsRef = useRef(false);
  const toolsRef = useRef(false);
  const toolsOffRef = useRef<string[]>([]);
  const webRef = useRef<WebMode>('off');
  const supportsToolsRef = useRef(false);
  const confirmRef = useRef(onConfirmRequest);
  useEffect(() => {
    confirmRef.current = onConfirmRequest;
  }, [onConfirmRequest]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Odgovor koji radi ili čeka na serveru (npr. posle povratka u aplikaciju): prati posao, prikazuje statusnu liniju
  // i osvježava sadržaj poruke sa servera. Ne kreira novi posao. Prati se samo dok posao radi.
  useEffect(() => {
    if (chatId === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let wasLive = false;
    const stopPolling = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    // Jedna provjera. Vraća true ako posao još radi.
    const tick = async (): Promise<boolean> => {
      // Ovaj uređaj sam šalje odgovor: stanje vodi tok, ne server.
      if (cancelled || abortRef.current !== null) return false;
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      const uuid = await getConversationUuid(db, chatId).catch(() => null);
      if (!serverUrl || !token || !uuid || cancelled) return false;
      const job = await getConversationJob(serverUrl, token, uuid).catch(() => null);
      if (cancelled) return false;
      const view = resolveConversationJobView(job);
      if (view.live && job) {
        wasLive = true;
        jobIdRef.current = job.id;
        credsRef.current = { serverUrl, token };
        setStatus({ kind: job.status === 'queued' ? 'queued' : 'thinking' });
        phaseRef.current = 'thinking';
        setPhase('thinking');
      }
      // Sadržaj sa servera (djelimičan dok radi, konačan kad završi) ide u lokalnu bazu.
      if (wasLive) {
        const remote = await getRemoteMessages(serverUrl, token, uuid).catch(() => null);
        if (remote && !cancelled) {
          for (const m of remote) {
            if (m.role !== 'assistant') continue;
            const meta = { ...((m.meta as Record<string, unknown> | null) ?? {}), status: m.status } as never;
            await updateSyncedMessageContent(db, m.id, m.content, meta).catch(() => undefined);
          }
          setReloadTick((n) => n + 1);
        }
      }
      if (!view.live && wasLive) {
        // Posao je završen: vraća se normalno stanje (obavještenje ide uz poruku, prema statusu).
        wasLive = false;
        jobIdRef.current = null;
        setStatus(null);
        phaseRef.current = 'idle';
        setPhase('idle');
      }
      return view.live;
    };
    const startPolling = () => {
      if (timer || cancelled) return;
      timer = setInterval(() => {
        void tick().then((live) => {
          if (!live) stopPolling();
        });
      }, 2000);
    };
    void tick().then((live) => {
      if (live) startPolling();
    });
    // Povratak u prvi plan: odmah provjeri stanje, ne čekaj sljedeći krug.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void tick().then((live) => {
        if (live) startPolling();
      });
    });
    return () => {
      cancelled = true;
      stopPolling();
      sub.remove();
    };
  }, [chatId, db]);

  // Da li model podržava razmišljanje (iz GET /models). Ako ne može da se provjeri: ne podržava.
  const refreshCaps = useCallback(async (name: string) => {
    const serverUrl = getServerUrl();
    const token = await loadToken().catch(() => null);
    let thinkingOk = false;
    let toolsOk = false;
    if (serverUrl && token) {
      const result = await fetchModels(serverUrl, token);
      if (result.ok) {
        const m = result.models.find((x) => x.name === name);
        thinkingOk = m?.supportsThinking === true;
        toolsOk = m?.supportsTools === true;
        // Cloud model (i ako nije na listi u .env): server ga poziva sa ključem sa servera, pa alati rade kad je server dostupan.
        if (cloudUpstream(name) !== null) toolsOk = true;
      }
    }
    // Cloud model: razmišljanje nije podržano. Alati dolaze sa servera (lista sa servera); bez servera nema alata.
    if (cloudUpstream(name) !== null) thinkingOk = false;
    supportsRef.current = thinkingOk;
    setSupportsThinking(thinkingOk);
    supportsToolsRef.current = toolsOk;
    setSupportsTools(toolsOk);
    // Novi razgovor: glavni prekidač prati podršku modela (uključen samo ako model podržava alate).
    if (chatIdRef.current === null) {
      toolsRef.current = defaultMasterOn(toolsOk);
      setToolsEnabledState(toolsRef.current);
    }
  }, []);

  // Sistemski prompt za zahtjev: upute projekta (ako ih ima), pa prompt razgovora.
  const currentSystem = useCallback(async (): Promise<string> => {
    const pid = projectRef.current;
    const instructions = pid === null ? '' : ((await getProject(db, pid).catch(() => null))?.instructions ?? '');
    return [instructions.trim(), systemRef.current.trim()].filter((part) => part !== '').join('\n\n');
  }, [db]);

  // Učitavanje razgovora i poruka pri promjeni razgovora.
  useEffect(() => {
    chatIdRef.current = chatId;
    // Novi razgovor (chatId === null) počinje prazan; ruta "new" je zasebna komponenta.
    if (chatId === null) return;
    let cancelled = false;
    Promise.all([getConversation(db, chatId), getMessages(db, chatId), getConversationProjectId(db, chatId)])
      .then(async ([conv, rows, projectOf]) => {
        if (cancelled) return;
        projectRef.current = projectOf;
        // Stari razgovori bez modela koriste model iz postavki.
        const convModel = conv?.model || getModel();
        modelRef.current = convModel;
        systemRef.current = conv?.systemPrompt ?? '';
        setModelState(convModel);
        setSystemPromptState(systemRef.current);
        setTitle(conv?.title ?? '');
        thinkingRef.current = conv?.thinking ?? false;
        setThinkingState(thinkingRef.current);
        toolsRef.current = conv?.toolsEnabled ?? false;
        setToolsEnabledState(toolsRef.current);
        toolsOffRef.current = conv?.toolsOff ?? [];
        setToolsOffState(toolsOffRef.current);
        webRef.current = conv?.webMode ?? 'off';
        setWebModeState(webRef.current);
        void refreshCaps(convModel);
        const toolMap = await listToolEventsByConversation(db, chatId);
        const sourceMap = await listSourcesByConversation(db, chatId);
        const attRows = await listAttachments(db, chatId);
        attachmentsRef.current = attRows;
        if (cancelled) return;
        setAttachments(attRows);
        // Prilozi uz poruke (poslani), po ID-u poruke.
        const attByMessage = new Map<number, AttachmentRow[]>();
        for (const a of await listAttachmentsByConversation(db, chatId)) {
          if (a.messageId !== null) attByMessage.set(a.messageId, [...(attByMessage.get(a.messageId) ?? []), a]);
        }
        setMessages(
          rows.map((r) => ({
            ...r,
            attachments: r.id !== undefined ? attByMessage.get(r.id) : undefined,
            sources: r.id !== undefined ? sourceMap.get(r.id) : undefined,
            tools: (toolMap.get(r.id ?? -1) ?? []).map((e) => ({
              callId: e.callId,
              name: e.name,
              args: e.args,
              result: e.resultSummary,
              error: e.error,
              durationMs: e.durationMs,
              status: e.status,
            })),
          }))
        );
      })
      .catch(() => {
        if (!cancelled) onNotice(t('errorGeneric'), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoadedFor(chatId);
      });
    return () => {
      cancelled = true;
    };
  }, [chatId, db, onNotice, t, refreshCaps, reloadTick]);

  const setPhaseBoth = (next: ChatPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  // Zajednički tok: šalje zahtjev i čuva odgovor (u bazi i u listi). Vraća se kad je sve završeno.
  // Obavještenje kad izmjena nije stigla na server (stavka ide u red za čekanje).
  const syncLater = useCallback(() => onNotice(t('syncLater'), 'info'), [onNotice, t]);

  const runStream = useCallback(
    async (
      convId: number,
      requestMessages: ChatTurn[],
      isNewChat: boolean,
      clientDropped: number,
      ids: { conversationId: string | null; userMessageId: string | null },
      // Ručno traženje na webu (dugme "Traži na webu"): uključuje alate i pretragu samo za ovaj odgovor.
      opts?: { web?: WebMode; attachments?: AttachmentRow[] }
    ) => {
      // UUID odgovora (isti ID se šalje serveru i upisuje lokalno). Bez razgovora na serveru, nema ID-jeva.
      const assistantUuid = ids.conversationId && ids.userMessageId ? newUuid() : null;
      // Broj izbačenih starijih poruka (klijent + server), prijavljuje se ispod odgovora.
      let contextTrimmed = clientDropped;
      // Cloud model sa ključem na telefonu ide direktno provajderu (bez servera i bez Maca).
      const modelNow = modelRef.current;
      const upstream = cloudUpstream(modelNow);
      const provider = cloudProvider(modelNow);
      // Isključena veza ili veza bez ključa: ništa se ne šalje, poruka kaže zašto.
      const config = provider !== null ? cloudConfig(provider) : null;
      if (config) {
        const state = await cloudState(config).catch(() => 'no_key' as const);
        if (state !== 'on') {
          onNotice(t(errorKeyFor(state === 'off' ? 'cloud_off' : 'cloud_no_key'), { name: config.name }), 'error');
          return;
        }
      }
      const directKey = config ? await config.store.loadKey().catch(() => null) : null;
      // Model za koji provajder kaže da ne prima slike: ništa se ne šalje.
      const imageRows = (opts?.attachments ?? attachmentsRef.current).filter((a) => a.kind === 'image');
      if (config && upstream !== null && imageRows.length > 0) {
        const vision = await config.store.loadVision().catch(() => ({}) as Record<string, boolean>);
        if (vision[upstream] === false) {
          onNotice(t(errorKeyFor('vision_unsupported'), { model: upstream }), 'error');
          return;
        }
      }
      const serverUrl = getServerUrl() ?? '';
      if (!serverUrl && !directKey) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }
      // Prilozi idu modelu samo kad je pretraga priloga uključena (inače model ne vidi prilog).
      // Prilozi poslane poruke dolaze kroz opts (oni više ne čekaju u traci).
      const sendRows = opts?.attachments ?? attachmentsRef.current;
      // Slike ne idu u alat za pretragu priloga (nemaju tekst); idu kao attachment_ids uz poruku.
      const attachIds = attachmentsSentToModel(toolsRef.current, supportsToolsRef.current, toolsOffRef.current, sendRows.length)
        ? sendRows.filter((a) => a.kind !== 'image').map((a) => a.serverId)
        : [];
      // Dijagnostika za razvoj: broj priloga i stanje alata (bez sadržaja).
      if (__DEV__) {
        console.log('[chat] prilozi', sendRows.length, 'alati', toolsRef.current, 'podrzava', supportsToolsRef.current, 'iskljuceno', toolsOffRef.current.join(','), 'poslato', attachIds.length);
      }
      let token: string | null = null;
      try {
        token = await loadToken();
      } catch {
        token = null;
      }
      if (!token && !directKey) {
        onNotice(t('testNoToken'), 'error');
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      // Posao na serveru: id dolazi događajem "job" (za Stop) i ostaje dok odgovor traje.
      jobIdRef.current = null;
      credsRef.current = { serverUrl, token: token ?? '' };
      setStreamText('');
      setThinkText('');
      setPhaseBoth('thinking');
      setStatus({ kind: 'thinking' });
      let thinkAcc = '';

      const started = Date.now();
      let collected: ToolView[] = [];
      let sources: SourceItem[] = [];
      let firstAt: number | null = null;
      let partial = '';
      let outcome: 'done' | 'aborted' | 'error' = 'done';
      let doneMeta: DoneMeta | undefined;
      try {
        const webNow = opts?.web ?? webRef.current;
        const masterNow = opts?.web !== undefined ? true : toolsRef.current;
        const note = webNote(masterNow, supportsToolsRef.current, webNow);
        // Isti tok teksta za oba puta (server i direktno na OpenRouter).
        const handleToken = (piece: string) => {
          // Prvi tekst odgovora: statusna linija nestaje.
          setStatus(null);
          if (firstAt === null) firstAt = Date.now();
          if (phaseRef.current !== 'streaming') setPhaseBoth('streaming');
          partial += piece;
          setStreamText(partial);
        };
        // Direktni režim: bez alata i pretrage (svjesna odluka), odgovor se ne traži sa servera.
        // Alati rade samo na serveru: kad su uključeni i model podržava, ide preko servera (sa alatima).
        // Server se provjerava samo kad treba alate; ako nije dostupan (npr. Mac ugašen), ide direktno bez alata.
        const wantsServer = toolsRef.current && supportsToolsRef.current && serverUrl !== '' && token !== null;
        const serverUp = wantsServer ? await serverReachable(serverUrl, token ?? '') : false;
        const useDirect = directKey !== null && upstream !== null && !serverUp;
        // Alati su traženi, a server ne odgovara: odgovor ide direktno, i korisnik to mora znati.
        if (useDirect && toolsRef.current && supportsToolsRef.current) {
          console.warn(`[chat] server nedostupan, direktno bez alata (provider=${provider})`);
          onNotice(t('noticeServerDownNoTools'), 'info');
        }
        // Direktni put sam šalje slike (server ih inače čita iz priloga).
        let directMessages = requestMessages;
        if (useDirect && imageRows.length > 0) {
          const images = await Promise.all(imageRows.map((a) => loadImageBase64(serverUrl, token ?? '', a.serverId))).catch(() => null);
          if (images === null) throw new Error('image_load');
          const last = requestMessages.map((m) => m.role).lastIndexOf('user');
          directMessages = requestMessages.map((m, i) => (i === last ? { ...m, images } : m));
        }
        const result =
          useDirect && directKey
            ? {
                outcome: await streamOpenRouter({
                  provider: provider ?? 'openrouter',
                  apiKey: directKey,
                  model: upstream ?? '',
                  messages: note ? [{ role: 'system', content: note }, ...directMessages] : directMessages,
                  signal: controller.signal,
                  onToken: handleToken,
                }),
                done: undefined,
              }
            : await streamChat({
          serverUrl,
          token: token ?? '',
          model: modelRef.current,
          // Cloud model preko servera (s alatima) koristi ključ ovog korisnika.
          cloudKey: directKey ?? undefined,
          // Pretraga "uvijek" dodaje kratku uputu modelu (samo kad je pretraga aktivna).
          messages: note ? [{ role: 'system', content: note }, ...requestMessages] : requestMessages,
          think: thinkingRef.current && supportsRef.current,
          history:
            ids.conversationId && ids.userMessageId && assistantUuid
              ? { conversationId: ids.conversationId, userMessageId: ids.userMessageId, assistantMessageId: assistantUuid }
              : undefined,
          // Alati: glavni prekidač + lista uključenih alata (pretraga se šalje samo ako nije isključena).
          ...buildToolRequest(masterNow, supportsToolsRef.current, toolsOffRef.current, webNow, attachIds.length > 0),
          attachments: attachIds,
          attachmentIds: sendRows.map((a) => a.serverId),
          onThinking: (piece) => {
            thinkAcc += piece;
            setThinkText(thinkAcc);
          },
          onStatus: (state) => setStatus(state),
          onJob: (id) => {
            jobIdRef.current = id;
          },
          onToolCall: (ev: ToolCallEvent) => {
            collected = [...collected, { callId: ev.id, name: ev.name, args: JSON.stringify(ev.arguments ?? {}), result: null, error: null, durationMs: null, status: 'running' }];
            setLiveTools(collected);
          },
          onToolResult: (ev: ToolResultEvent) => {
            collected = collected.map((t) =>
              t.callId === ev.id
                ? {
                    ...t,
                    status: ev.ok ? 'ok' : 'error',
                    result: ev.ok && ev.result !== undefined ? JSON.stringify(ev.result).slice(0, 12000) : null,
                    error: ev.ok ? null : (ev.error ?? 'error'),
                    durationMs: ev.duration_ms,
                  }
                : t
            );
            setLiveTools(collected);
          },
          onContextTrimmed: (dropped: number) => {
            contextTrimmed += dropped;
          },
          onSources: (ev: SourcesEvent) => {
            sources = [...sources, ...ev.items.map(({ n, title, url, domain }: SourceItem) => ({ n, title, url, domain }))];
          },
          onConfirmRequired: (ev: ToolCallEvent) => {
            const ask = confirmRef.current;
            if (!ask) {
              void respondToolConfirm(serverUrl, token ?? '', ev.id, false);
              return;
            }
            void ask(ev.name, ev.arguments, ev.preview).then((ok) => respondToolConfirm(serverUrl, token ?? '', ev.id, ok));
          },
          signal: controller.signal,
          onToken: handleToken,
        });
        if (result.outcome === 'aborted') outcome = 'aborted';
        doneMeta = result.done;
      } catch (err) {
        outcome = 'error';
        const direct = err instanceof OpenRouterChatError ? err : null;
        const imageFailed = err instanceof Error && err.message === 'image_load';
        const code = err instanceof ChatError ? err.code : direct ? cloudErrorCode(direct.code) : imageFailed ? 'image_load' : 'network';
        const params: Record<string, string> = {
          ...(err instanceof ChatError ? err.params : {}),
          ...(config ? { name: config.name } : {}),
          ...(direct?.status ? { status: String(direct.status) } : {}),
        };
        // Zapis za razvoj: samo kod greške, provajder i status (nikad ključ ni sadržaj).
        console.warn(`[chat] greška ${code} provider=${provider ?? 'lokalni'} status=${params.status ?? '-'}`);
        onNotice(t(errorKeyFor(code), params), 'error');
      } finally {
        // Ono što je stiglo do prekida ili greške se čuva kao odgovor.
        if (partial.trim().length > 0) {
          try {
            const meta: MessageMeta = {
              model: modelRef.current,
              totalMs: doneMeta?.total_ms ?? Date.now() - started,
              loadMs: doneMeta?.load_ms ?? null,
              promptEvalMs: doneMeta?.prompt_eval_ms ?? null,
              evalMs: doneMeta?.eval_ms ?? null,
              promptTokens: doneMeta?.prompt_tokens ?? null,
              completionTokens: doneMeta?.completion_tokens ?? null,
              firstTokenMs: firstAt === null ? null : firstAt - started,
              doneReason: outcome === 'aborted' ? 'aborted' : (doneMeta?.done_reason ?? 'stop'),
              finishedAt: Date.now(),
              webCheck: doneMeta?.web_check ?? null,
              contextTrimmed,
            };
            const botId = await addMessage(db, convId, 'bot', partial, meta, assistantUuid);
            notifyConversationsChanged();
            // Poruke su stigle na server kroz /chat (ako nije bilo greške); kod greške ide u red za čekanje.
            if (ids.conversationId && ids.userMessageId && assistantUuid) {
              // Direktni režim: server nije dobio poruke, pa idu u red za sinhronizaciju (kad se Mac vrati).
              if (outcome === 'error' || directKey) await enqueueSync(db, ids.conversationId, 'upsert_messages').catch(() => undefined);
              else await markMessagesSynced(db, [ids.userMessageId, assistantUuid], Date.now()).catch(() => undefined);
            }
            if (sources.length > 0) await addSources(db, botId, sources);
            if (collected.length > 0) {
              await addToolEvents(
                db,
                botId,
                collected.map((t) => ({
                  callId: t.callId,
                  name: t.name,
                  args: t.args,
                  resultSummary: t.result,
                  error: t.error,
                  durationMs: t.durationMs,
                  status: t.status === 'error' ? 'error' : 'ok',
                }))
              );
            }
            setMessages((prev) => [
              ...prev,
              { id: botId, role: 'bot', content: partial, meta, tools: collected, reasoning: thinkAcc || undefined, sources: sources.length > 0 ? sources : undefined },
            ]);
          } catch {
            onNotice(t('errorGeneric'), 'error');
          }
        }
        setStreamText('');
        setThinkText('');
        setLiveTools([]);
        setStatus(null);
        abortRef.current = null;
        setPhaseBoth('idle');
        if (outcome === 'aborted') hapticStop();
        if (outcome === 'done' && partial.trim().length > 0) hapticDone();
        // Novi razgovor se otvara tek kad je odgovor sačuvan.
        if (isNewChat) onChatCreated(convId);
      }
    },
    [db, onChatCreated, onNotice, t]
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || phaseRef.current !== 'idle') return;
      if (!getServerUrl()) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }

      let id = chatIdRef.current;
      const isNewChat = id === null;
      let userId: number;
      // Prilozi koji čekaju slanje: postaju prilozi ove poruke.
      let sentAttachments: AttachmentRow[] = [];
      // UUID razgovora i korisničke poruke: isti ID-jevi idu i na server.
      const userUuid = newUuid();
      let convUuid: string | null = null;
      try {
        if (id === null) {
          modelRef.current = getModel();
          convUuid = newUuid();
          const acc = await loadAccount().catch(() => null);
          id = await createConversation(db, text, modelRef.current, convUuid, acc ? String(acc.id) : null);
          notifyConversationsChanged();
          setTitle(makeTitle(text));
          // Automatski naslov iz prve poruke: lokalno odmah, pa red čekanja za server.
          const auto = autoTitleFrom(text);
          if (auto) {
            await setAutoTitle(db, id, auto).catch(() => undefined);
            setTitle(auto);
            notifyConversationsChanged();
            await syncConversationUpdate(db, id, { title: auto }, syncLater).catch(() => undefined);
          }
          if (systemRef.current) await setSystemPrompt(db, id, systemRef.current);
          if (projectRef.current !== null) await setConversationProject(db, id, projectRef.current).catch(() => undefined);
          await setToolsEnabled(db, id, toolsRef.current).catch(() => undefined);
          await setToolsOff(db, id, toolsOffRef.current).catch(() => undefined);
          await setConversationWebMode(db, id, webRef.current).catch(() => undefined);
          setModelState(modelRef.current);
        }
        if (convUuid === null) convUuid = await getConversationUuid(db, id);
        userId = await addMessage(db, id, 'user', text, null, userUuid);
        sentAttachments = attachmentsRef.current;
        if (sentAttachments.length > 0) await linkPendingAttachments(db, id, userId);
      } catch {
        onNotice(t('errorGeneric'), 'error');
        return;
      }
      chatIdRef.current = id;
      // Prilozi više ne čekaju u traci: prikazuju se uz poruku.
      if (sentAttachments.length > 0) {
        attachmentsRef.current = [];
        setAttachments([]);
      }
      const userMessage: Message = {
        id: userId,
        role: 'user',
        content: text,
        attachments: sentAttachments.length > 0 ? sentAttachments.map((a) => ({ ...a, messageId: userId })) : undefined,
      };
      const next = [...messagesRef.current, userMessage];
      setMessages(next);
      const req = buildRequestInfo(await currentSystem(), next as PlainMessage[]);
      await runStream(
        id,
        req.messages,
        isNewChat,
        req.dropped,
        { conversationId: convUuid, userMessageId: userUuid },
        { attachments: sentAttachments }
      );
    },
    [db, onNotice, runStream, t, syncLater, currentSystem]
  );

  // Regeneracija: briše zadnji odgovor i traži novi na istu korisničku poruku.
  const regenerate = useCallback(async (opts?: { web?: WebMode }) => {
    const id = chatIdRef.current;
    if (id === null || phaseRef.current !== 'idle') return;
    const list = messagesRef.current as PlainMessage[];
    const index = regenerateTarget(list);
    if (index === -1 || list[index].id === undefined) return;
    const target = list[index];
    try {
      await purgeImagesNow(db, await imagesAfterMessage(db, id, target.id as number, false));
      await deleteMessagesAfter(db, id, target.id as number);
    } catch {
      onNotice(t('errorGeneric'), 'error');
      return;
    }
    const kept = messagesRef.current.slice(0, index + 1);
    setMessages(kept);
    // Server mora prvo odsjeći stare odgovore (prije novog), inače bi se novi odmah obrisao.
    const convUuid0 = await getConversationUuid(db, id);
    const userUuid0 = await getLastUserMessageUuid(db, id);
    if (convUuid0 && userUuid0) {
      const lastUser = [...kept].reverse().find((m) => m.role === 'user');
      await enqueueSync(db, convUuid0, 'edit_message', { messageUuid: userUuid0, content: lastUser?.content ?? '', truncate_after: true, updated_at: Date.now() }).catch(() => undefined);
      if (!(await syncBeforeStream(db, convUuid0, syncLater).catch(() => false))) return;
    }
    const req = buildRequestInfo(await currentSystem(), kept as PlainMessage[]);
    const convUuid = await getConversationUuid(db, id);
    const userUuid = await getLastUserMessageUuid(db, id);
    // Regeneracija šalje priloge iste korisničke poruke (oni su uz poruku, ne u traci).
    const lastUserAttachments = [...kept].reverse().find((m) => m.role === 'user')?.attachments ?? [];
    await runStream(id, req.messages, false, req.dropped, { conversationId: convUuid, userMessageId: userUuid }, { ...opts, attachments: lastUserAttachments });
  }, [db, onNotice, runStream, t, syncLater, currentSystem]);

  // Uređivanje: korisnička poruka se mijenja, sve poslije nje se briše, i odgovor se traži ponovo.
  const edit = useCallback(
    async (messageId: number, raw: string) => {
      const id = chatIdRef.current;
      const text = raw.trim();
      if (id === null || !text || phaseRef.current !== 'idle') return;
      const index = editTarget(messagesRef.current as PlainMessage[], messageId);
      if (index === -1) return;
      try {
        await updateMessageContent(db, messageId, text);
        await purgeImagesNow(db, await imagesAfterMessage(db, id, messageId, false));
        await deleteMessagesAfter(db, id, messageId);
      } catch {
        onNotice(t('errorGeneric'), 'error');
        return;
      }
      const kept = messagesRef.current.slice(0, index).concat({ ...messagesRef.current[index], content: text });
      setMessages(kept);
      const convUuid1 = await getConversationUuid(db, id);
      const userUuid1 = await getMessageUuid(db, messageId);
      if (convUuid1 && userUuid1) {
        await enqueueSync(db, convUuid1, 'edit_message', { messageUuid: userUuid1, content: text, truncate_after: true, updated_at: Date.now() }).catch(() => undefined);
        if (!(await syncBeforeStream(db, convUuid1, syncLater).catch(() => false))) return;
      }
      const req = buildRequestInfo(await currentSystem(), kept as PlainMessage[]);
      const convUuid = await getConversationUuid(db, id);
      const userUuid = await getMessageUuid(db, messageId);
      const lastUserAttachments = [...kept].reverse().find((m) => m.role === 'user')?.attachments ?? [];
      await runStream(id, req.messages, false, req.dropped, { conversationId: convUuid, userMessageId: userUuid }, { attachments: lastUserAttachments });
    },
    [db, onNotice, runStream, t, syncLater, currentSystem]
  );

  // Model po razgovoru. Za novi razgovor važi kad se kreira.
  const setModel = useCallback(
    async (name: string) => {
      modelRef.current = name;
      setModelState(name);
      void refreshCaps(name);
      const id = chatIdRef.current;
      if (id !== null) {
        await setConversationModel(db, id, name).catch(() => undefined);
        notifyConversationsChanged();
        await syncConversationUpdate(db, id, { model: name }, syncLater).catch(() => undefined);
      }
    },
    [db, refreshCaps, syncLater]
  );

  // Alati uključeni/isključeni za ovaj razgovor (samo ako model podržava).
  // Pojedinačni alat uključen/isključen za ovaj razgovor.
  const setToolOn = useCallback(
    async (key: string, on: boolean) => {
      const next = on ? toolsOffRef.current.filter((k) => k !== key) : [...new Set([...toolsOffRef.current, key])];
      toolsOffRef.current = next;
      setToolsOffState(next);
      const id = chatIdRef.current;
      if (id !== null) await setToolsOff(db, id, next).catch(() => undefined);
    },
    [db]
  );

  const setTools = useCallback(
    async (on: boolean) => {
      toolsRef.current = on;
      setToolsEnabledState(on);
      const id = chatIdRef.current;
      if (id !== null) await setToolsEnabled(db, id, on).catch(() => undefined);
    },
    [db]
  );

  // Prilog razgovora: upload na server, pa lokalni zapis za prikaz.
  const attachFile = useCallback(
    async (file: PickedFile) => {
      const id = chatIdRef.current;
      if (id === null) return;
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }
      setAttaching(true);
      try {
        const up = await uploadAttachment(serverUrl, token, file);
        await addAttachment(db, id, up);
        const rows = await listAttachments(db, id);
        attachmentsRef.current = rows;
        setAttachments(rows);
      } catch (err) {
        onNotice(attachErrorText(err, t), 'error');
      } finally {
        setAttaching(false);
      }
    },
    [db, onNotice, t]
  );

  // Slika iz galerije ili kamere: smanjenje na 1024 px, upload (zasebna ruta), pa lokalni zapis kao kod priloga.
  const attachImage = useCallback(
    async (picked: { uri: string; width?: number; height?: number }) => {
      const id = chatIdRef.current;
      if (id === null) return;
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }
      setAttaching(true);
      try {
        const img = await prepareImage(picked.uri, picked.width, picked.height);
        if (base64Bytes(img.data) > IMAGE_MAX_BYTES) throw { code: 'too_large' };
        const name = imageFileName();
        const up = await uploadImage(serverUrl, token, img, name);
        await saveLocalImage(up.serverId, img.data);
        await addAttachment(db, id, up);
        const rows = await listAttachments(db, id);
        attachmentsRef.current = rows;
        setAttachments(rows);
      } catch (err) {
        onNotice(attachErrorText(err, t), 'error');
      } finally {
        setAttaching(false);
      }
    },
    [db, onNotice, t]
  );

  // Izmijenjena slika iz pregleda (base64): novi prilog, da se može ponovo poslati (original ostaje).
  const attachBase64 = useCallback(
    async (data: string) => {
      const id = chatIdRef.current;
      if (id === null) return;
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!serverUrl || !token) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }
      setAttaching(true);
      try {
        const name = imageFileName();
        const up = await uploadImage(serverUrl, token, { data, mime: 'image/jpeg' }, name);
        await saveLocalImage(up.serverId, data);
        await addAttachment(db, id, up);
        const rows = await listAttachments(db, id);
        attachmentsRef.current = rows;
        setAttachments(rows);
      } catch (err) {
        onNotice(attachErrorText(err, t), 'error');
      } finally {
        setAttaching(false);
      }
    },
    [db, onNotice, t]
  );

  // Brisanje priloga: prvo na serveru (ako ne uspije, lokalni zapis ostaje), pa lokalno.
  const removeAttachment = useCallback(
    async (row: AttachmentRow) => {
      const serverUrl = getServerUrl();
      const token = await loadToken().catch(() => null);
      try {
        if (serverUrl && token) await deleteAttachment(serverUrl, token, row.serverId);
      } catch (err) {
        onNotice(attachErrorText(err, t), 'error');
        return;
      }
      if (row.kind === 'image') await deleteLocalImage(row.serverId).catch(() => undefined);
      await deleteAttachmentRow(db, row.id);
      const rows = await listAttachments(db, row.conversationId);
      attachmentsRef.current = rows;
      setAttachments(rows);
    },
    [db, onNotice, t]
  );

  // Pretraga na webu: isključeno / auto / uvijek (za ovaj razgovor).
  const setWebMode = useCallback(
    async (mode: WebMode) => {
      webRef.current = mode;
      setWebModeState(mode);
      const id = chatIdRef.current;
      if (id !== null) await setConversationWebMode(db, id, mode).catch(() => undefined);
    },
    [db]
  );

  // Razmišljanje uključeno/isključeno za ovaj razgovor.
  const setThinking = useCallback(
    async (on: boolean) => {
      thinkingRef.current = on;
      setThinkingState(on);
      const id = chatIdRef.current;
      if (id !== null) await setConversationThinking(db, id, on).catch(() => undefined);
    },
    [db]
  );

  // Sistemski prompt po razgovoru. Za novi razgovor se primjenjuje kad se kreira.
  const setPrompt = useCallback(
    async (text: string) => {
      systemRef.current = text.trim();
      setSystemPromptState(systemRef.current);
      const id = chatIdRef.current;
      if (id !== null) await setSystemPrompt(db, id, systemRef.current).catch(() => undefined);
    },
    [db]
  );

  // Stop: prvo zaustavlja posao na serveru (da se odgovor ne nastavi bez veze), pa prekida lokalni tok.
  const stop = useCallback(() => {
    const id = jobIdRef.current;
    const creds = credsRef.current;
    if (id && creds) void stopChatJob(creds.serverUrl, creds.token, id);
    abortRef.current?.abort();
  }, []);

  // Brisanje jedne poruke (ostale ostaju).
  const removeOne = useCallback(
    async (messageId: number) => {
      try {
        await purgeImagesNow(db, await imagesOfMessages(db, [messageId]));
        await deleteMessage(db, messageId);
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } catch {
        onNotice(t('errorGeneric'), 'error');
      }
    },
    [db, onNotice, t]
  );

  // "Riavvolgi": briše korisničku poruku i sve poslije nje; tekst se vraća u polje za unos.
  // Vraća tekst poruke (ili null ako nije moguće).
  const rewind = useCallback(
    async (messageId: number): Promise<string | null> => {
      const id = chatIdRef.current;
      const index = messagesRef.current.findIndex((m) => m.id === messageId);
      if (id === null || index === -1 || phaseRef.current !== 'idle') return null;
      const text = messagesRef.current[index].content;
      try {
        await purgeImagesNow(db, await imagesAfterMessage(db, id, messageId, true));
        await rewindFrom(db, id, messageId);
      } catch {
        onNotice(t('errorGeneric'), 'error');
        return null;
      }
      setMessages(messagesRef.current.slice(0, index));
      return text;
    },
    [db, onNotice, t]
  );

  // Indikator konteksta: procijenjeni tokeni istorije koja stane u budžet (nije tačno brojanje modela).
  const contextTokens = useMemo(() => keptHistoryTokens(buildHistory(messages)), [messages]);
  const contextBudget = CONTEXT_BUDGET_TOKENS;

  // Ručno preimenovanje razgovora (iz izbornika razgovora).
  const rename = useCallback(
    async (name: string) => {
      const id = chatIdRef.current;
      if (id === null) return;
      await renameConversation(db, id, name);
      notifyConversationsChanged();
      setTitle(name.trim());
      await syncConversationUpdate(db, id, { title: name.trim() }, syncLater).catch(() => undefined);
    },
    [db, syncLater]
  );

  return {
    // Novi razgovor je spreman odmah; postojeći kad su mu poruke učitane.
    ready: chatId === null || loadedFor === chatId,
    title,
    rename,
    thinking,
    supportsThinking,
    setThinking,
    toolsEnabled,
    supportsTools,
    toolsOff,
    setToolOn,
    setTools,
    webMode,
    setWebMode,
    attachments,
    attaching,
    attachFile,
    attachImage,
    attachBase64,
    removeAttachment,
    attachmentsOff: attachments.length > 0 && !attachmentsSentToModel(toolsEnabled, supportsTools, toolsOff, attachments.length),
    liveTools,
    thinkText,
    status,
    messages,
    phase,
    streamText,
    model,
    systemPrompt,
    contextCount: messages.length,
    contextTokens,
    contextBudget,
    send,
    regenerate,
    edit,
    stop,
    removeOne,
    rewind,
    setModel,
    setPrompt,
  };
}
