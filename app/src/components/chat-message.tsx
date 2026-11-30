// Jedna poruka. Korisnik: zaobljeni mjehur desno (dugi pritisak: uredi, obriši, riavvolgi).
// Model: markdown lijevo, ispod reda akcija (kopiraj, ponovo generiši, obriši, još) i značka brzine.
import { memo, useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import type { Message } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';
import { Markdown } from '@/components/markdown';
import { ToolCard } from '@/components/tool-card';
import { ThinkingBlock } from '@/components/thinking-block';
import { badgeSpeed } from '@/chat/metrics';
import { useI18n } from '@/i18n';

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
  const { t } = useI18n();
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
  // Izvori su u kartici pretrage; ako kartice nema, prikazuju se ispod odgovora.
  const hasWebCard = message.tools?.some((tool) => tool.name === 'web_search') ?? false;
  const uncited = message.meta?.webCheck === 'uncited';
  const trimmed = (message.meta?.contextTrimmed ?? 0) > 0;
  const canAct = message.id !== undefined;

  return (
    <View style={styles.botRow}>
      {message.reasoning ? <ThinkingBlock text={message.reasoning} live={false} /> : null}
      {message.tools?.map((tool) => (
        <ToolCard key={tool.callId} tool={tool} sources={tool.name === 'web_search' ? message.sources : undefined} />
      ))}
      <Pressable onPress={() => onDetails?.(message)} disabled={!message.meta}>
        <Markdown text={message.content} />
      </Pressable>
      {message.sources && message.sources.length > 0 && !hasWebCard ? (
        <View style={styles.sources}>
          <Text style={styles.sourcesTitle}>{t('sourcesTitle')}</Text>
          {message.sources.map((src) => (
            <Pressable
              key={`${src.n}-${src.url}`}
              style={styles.source}
              onPress={() => void Linking.openURL(src.url)}
              accessibilityRole="link"
              accessibilityLabel={src.title}>
              <Text style={styles.sourceNum}>{src.n}</Text>
              <View style={styles.sourceText}>
                <Text style={styles.sourceTitle} numberOfLines={1}>
                  {src.title}
                </Text>
                <Text style={styles.sourceDomain} numberOfLines={1}>
                  {src.domain}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {trimmed ? <Text style={styles.trimNote}>{t('contextTrimmedNote')}</Text> : null}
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
          {uncited ? (
            <View style={styles.uncited} accessibilityLabel={t('webUncited')}>
              <Ionicons name="alert-circle-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.uncitedText}>{t('webUncited')}</Text>
            </View>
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
    trimNote: {
      marginTop: 10,
      color: c.textSecondary,
      fontSize: Type.small,
      fontStyle: 'italic',
    },
    sources: {
      marginTop: 12,
      gap: 6,
    },
    sourcesTitle: {
      color: c.textSecondary,
      fontSize: Type.small,
      fontWeight: '600',
    },
    source: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radius.card,
      backgroundColor: c.surfaceHigh,
    },
    sourceNum: {
      color: c.accent,
      fontSize: Type.small,
      fontWeight: '700',
      minWidth: 16,
    },
    sourceText: {
      flex: 1,
    },
    sourceTitle: {
      color: c.text,
      fontSize: Type.small,
    },
    sourceDomain: {
      color: c.textSecondary,
      fontSize: 12,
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
    uncited: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginLeft: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: Radius.pill,
      backgroundColor: c.surfaceHigh,
    },
    uncitedText: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    badgeText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
  });
}
