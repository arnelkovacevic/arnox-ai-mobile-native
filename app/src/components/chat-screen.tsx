// Ekran razgovora: gornja traka, lista poruka (FlatList), pokazatelj "model razmišlja",
// streaming odgovor i unos sa dugmetom Stop. Logika slanja je u useChat.
import { useCallback, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layout, Type, Radius, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import type { Message } from '@/utils/interfaces';
import { useChat } from '@/chat/use-chat';
import { ChatMessage } from '@/components/chat-message';
import { MessageInput } from '@/components/message-input';
import { useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';

const logo = require('@/assets/images/logo.png');

interface Props {
  chatId: number | null;
}

export function ChatScreen({ chatId }: Props) {
  const router = useRouter();
  const navigation = useNavigation();
  const toast = useToast();
  const { t } = useI18n();
  const { top } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const listRef = useRef<FlatList<Message>>(null);

  const onChatCreated = useCallback((id: number) => router.replace(`/chat/${id}`), [router]);
  const onNotice = useCallback((message: string, kind: 'info' | 'error') => toast.show(message, kind), [toast]);

  const { messages, phase, streamText, model, send, stop } = useChat({ chatId, onChatCreated, onNotice });
  const busy = phase !== 'idle';
  const empty = messages.length === 0 && !busy;

  const openMenu = () => {
    // Ekran je unutar drawera, pa navigacija ima openDrawer().
    (navigation as unknown as { openDrawer?: () => void }).openDrawer?.();
  };

  const footer = busy ? (
    phase === 'thinking' ? (
      <View style={styles.thinking}>
        <ActivityIndicator color={colors.textSecondary} />
        <Text style={styles.thinkingText}>{t('chatThinking')}</Text>
      </View>
    ) : (
      <ChatMessage message={{ role: 'bot', content: streamText }} />
    )
  ) : null;

  return (
    <View style={styles.page}>
      <View style={[styles.topBar, { paddingTop: top + 6 }]}>
        <Pressable style={styles.roundButton} onPress={openMenu} accessibilityLabel={t('chats')}>
          <Ionicons name="menu" size={22} color={colors.icon} />
        </Pressable>

        <Pressable style={styles.modelPill} onPress={() => router.push('/settings/server')}>
          <Ionicons name="flash-outline" size={16} color={colors.accent} />
          <Text style={styles.modelText} numberOfLines={1}>
            {model}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.accent} />
        </Pressable>

        <Pressable style={styles.roundButton} onPress={() => router.push('/new')} accessibilityLabel={t('newChat')}>
          <Ionicons name="create-outline" size={22} color={colors.icon} />
        </Pressable>
      </View>

      {empty ? (
        <View style={styles.greetingWrap}>
          <Image source={logo} style={styles.logo} />
          <Text style={styles.greeting}>{t('greeting')}</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          style={styles.list}
          data={messages}
          renderItem={({ item }) => <ChatMessage message={item} />}
          keyExtractor={(item, index) => String(item.id ?? `local-${index}`)}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="on-drag"
          ListFooterComponent={footer ?? undefined}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />
      )}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <MessageInput onSend={send} onStop={stop} busy={busy} />
      </KeyboardAvoidingView>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: c.bg,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingBottom: 8,
    },
    roundButton: {
      width: Layout.iconButton,
      height: Layout.iconButton,
      borderRadius: Layout.iconButton / 2,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modelPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '60%',
      height: Layout.iconButton,
      paddingHorizontal: 14,
      borderRadius: Radius.pill,
      backgroundColor: c.surface,
    },
    modelText: {
      fontSize: Type.body,
      fontWeight: '600',
      color: c.accent,
    },
    greetingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 14,
      paddingBottom: 90,
    },
    logo: {
      width: 56,
      height: 56,
      borderRadius: 14,
    },
    greeting: {
      fontSize: 22,
      fontWeight: '600',
      color: c.text,
    },
    list: {
      flex: 1,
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
  });
}
