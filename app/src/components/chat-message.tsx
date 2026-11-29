// Jedna poruka. Korisnik: zaobljeni mjehur desno (dugi pritisak: uredi, obriši, riavvolgi).
// Model: markdown lijevo, ispod reda akcija (kopiraj, ponovo generiši, obriši, još) i značka brzine.
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import type { Message } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';
import { Markdown } from '@/components/markdown';
import { ToolCard } from '@/components/tool-card';
import { badgeSpeed } from '@/chat/metrics';

interface Props {
  message: Message;
  isLastBot?: boolean;
  onLongPress?: (message: Message) => void;
  onCopy?: (message: Message) => void;
  onRegenerate?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  onMore?: (message: Message) => void;
  onDetails?: (message: Message) => void;
}

function ChatMessageBase({ message, isLastBot = false, onLongPress, onCopy, onRegenerate, onDelete, onMore, onDetails }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (message.role === 'user') {
    return (
      <Pressable style={styles.userRow} onLongPress={() => onLongPress?.(message)} delayLongPress={350}>
        <View style={styles.userBubble}>
          <Text selectable style={styles.userText}>
            {message.content}
          </Text>
        </View>
      </Pressable>
    );
  }

  const speed = badgeSpeed(message.meta);
  const canAct = message.id !== undefined;

  return (
    <View style={styles.botRow}>
      {message.tools?.map((tool) => (
        <ToolCard key={tool.callId} tool={tool} />
      ))}
      <Pressable onPress={() => onDetails?.(message)} disabled={!message.meta}>
        <Markdown text={message.content} />
      </Pressable>
      {canAct ? (
        <View style={styles.actions}>
          <Pressable style={styles.action} onPress={() => onCopy?.(message)} hitSlop={6} accessibilityLabel="copy">
            <Ionicons name="copy-outline" size={18} color={colors.textSecondary} />
          </Pressable>
          {isLastBot ? (
            <Pressable style={styles.action} onPress={() => onRegenerate?.(message)} hitSlop={6} accessibilityLabel="refresh">
              <Ionicons name="refresh-outline" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : null}
          <Pressable style={styles.action} onPress={() => onDelete?.(message)} hitSlop={6} accessibilityLabel="delete">
            <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
          </Pressable>
          <Pressable style={styles.action} onPress={() => onMore?.(message)} hitSlop={6} accessibilityLabel="more">
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
          </Pressable>
          {speed ? (
            <Pressable style={styles.badge} onPress={() => onDetails?.(message)} accessibilityLabel={speed}>
              <Text style={styles.badgeText}>{speed}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export const ChatMessage = memo(ChatMessageBase);

function makeStyles(c: Palette) {
  return StyleSheet.create({
    userRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: 16,
      marginVertical: 6,
    },
    userBubble: {
      maxWidth: '82%',
      backgroundColor: c.bubble,
      borderRadius: Radius.card,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    userText: {
      color: c.bubbleText,
      fontSize: Type.body,
      lineHeight: 22,
    },
    botRow: {
      paddingHorizontal: 20,
      marginVertical: 8,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginTop: 10,
    },
    action: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      marginLeft: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: Radius.pill,
      backgroundColor: c.surfaceHigh,
    },
    badgeText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
  });
}
