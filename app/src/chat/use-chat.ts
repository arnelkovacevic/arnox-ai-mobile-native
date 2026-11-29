// Hook za razgovor: učitava razgovor i poruke, šalje ih serveru, prikazuje tokene dok stižu i čuva odgovor.
// Razgovor pamti svoj model (novi razgovor dobija model iz postavki u trenutku kreiranja).
// Stop prekida zahtjev. Greške idu preko onNotice (Toast), nikad Alert.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatError, streamChat } from '@/api/chat';
import { useSQLiteContext } from '@/db';
import { addMessage, createConversation, getConversation, getMessages } from '@/db/conversations';
import { loadToken } from '@/storage/token';
import { getModel, getServerUrl } from '@/storage/settings';
import { useI18n } from '@/i18n';
import type { Message } from '@/utils/interfaces';
import { buildHistory, errorKeyFor } from './history';

export type ChatPhase = 'idle' | 'thinking' | 'streaming';

interface Options {
  chatId: number | null;
  onChatCreated: (id: number) => void;
  onNotice: (message: string, kind: 'info' | 'error') => void;
}

export function useChat({ chatId, onChatCreated, onNotice }: Options) {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [messages, setMessages] = useState<Message[]>([]);
  const [phase, setPhase] = useState<ChatPhase>('idle');
  const [streamText, setStreamText] = useState('');
  const [model, setModel] = useState<string>(() => getModel());

  const chatIdRef = useRef<number | null>(chatId);
  const modelRef = useRef<string>(model);
  const messagesRef = useRef<Message[]>(messages);
  const phaseRef = useRef<ChatPhase>('idle');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Učitavanje razgovora i poruka pri promjeni razgovora.
  useEffect(() => {
    chatIdRef.current = chatId;
    // Novi razgovor (chatId === null) počinje prazan; ruta "new" je zasebna komponenta.
    if (chatId === null) return;
    let cancelled = false;
    Promise.all([getConversation(db, chatId), getMessages(db, chatId)])
      .then(([conv, rows]) => {
        if (cancelled) return;
        // Stari razgovori bez modela (iz verzije 2) koriste model iz postavki.
        const convModel = conv?.model || getModel();
        modelRef.current = convModel;
        setModel(convModel);
        setMessages(rows);
      })
      .catch(() => {
        if (!cancelled) onNotice(t('errorGeneric'), 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [chatId, db, onNotice, t]);

  const setPhaseBoth = (next: ChatPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || phaseRef.current !== 'idle') return;

      const serverUrl = getServerUrl();
      if (!serverUrl) {
        onNotice(t('serverNotConfigured'), 'error');
        return;
      }
      let token: string | null = null;
      try {
        token = await loadToken();
      } catch {
        token = null;
      }
      if (!token) {
        onNotice(t('testNoToken'), 'error');
        return;
      }

      // Korisnikova poruka se odmah čuva i prikazuje.
      let id = chatIdRef.current;
      const isNewChat = id === null;
      try {
        if (id === null) {
          modelRef.current = getModel();
          id = await createConversation(db, text, modelRef.current);
          setModel(modelRef.current);
        }
        await addMessage(db, id, 'user', text);
      } catch {
        onNotice(t('errorGeneric'), 'error');
        return;
      }
      chatIdRef.current = id;
      const userMessage: Message = { role: 'user', content: text };
      const history = buildHistory([...messagesRef.current, userMessage]);
      setMessages((prev) => [...prev, userMessage]);

      const controller = new AbortController();
      abortRef.current = controller;
      setStreamText('');
      setPhaseBoth('thinking');

      let partial = '';
      try {
        await streamChat({
          serverUrl,
          token,
          model: modelRef.current,
          messages: history,
          signal: controller.signal,
          onToken: (piece) => {
            if (phaseRef.current !== 'streaming') setPhaseBoth('streaming');
            partial += piece;
            setStreamText(partial);
          },
        });
      } catch (err) {
        const code = err instanceof ChatError ? err.code : 'network';
        const params = err instanceof ChatError ? err.params : {};
        onNotice(t(errorKeyFor(code), params), 'error');
      } finally {
        // Ono što je stiglo do prekida ili greške se čuva kao odgovor.
        if (partial.trim().length > 0) {
          try {
            await addMessage(db, id, 'bot', partial);
            setMessages((prev) => [...prev, { role: 'bot', content: partial }]);
          } catch {
            onNotice(t('errorGeneric'), 'error');
          }
        }
        setStreamText('');
        abortRef.current = null;
        setPhaseBoth('idle');
        // Novi razgovor se otvara tek kad je odgovor sačuvan, da ekran ne bi bio zamijenjen usred streaminga.
        if (isNewChat) onChatCreated(id);
      }
    },
    [db, onChatCreated, onNotice, t]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { messages, phase, streamText, model, send, stop };
}
