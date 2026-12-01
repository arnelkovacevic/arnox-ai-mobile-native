// Jedna poruka. Korisnik: zaobljeni mjehur desno (dugi pritisak: uredi, obriši, riavvolgi).
// Model: markdown lijevo, ispod reda akcija (kopiraj, ponovo generiši, obriši, još) i značka brzine.
import { memo, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import type { Message } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';
import { Markdown } from '@/components/markdown';
import { ToolCard } from '@/components/tool-card';
import { ThinkingBlock } from '@/components/thinking-block';
import { BottomSheet } from '@/components/bottom-sheet';
import { SourceIcon } from '@/components/source-icon';
import { AttachmentCard } from '@/components/attachment-card';
import { badgeSpeed } from '@/chat/metrics';
import { useI18n } from '@/i18n';

interface Props {
  message: Message;
  isLastBot?: boolean;
  onLongPress?: (message: Message) => void;
  onCopy?: (message: Message) => void;
  onRegenerate?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  // Dugme za izbornik prima tačku dodira, pa se izbornik otvara uz dugme.
  onMore?: (message: Message, anchor: { x: number; y: number }) => void;
  onDetails?: (message: Message) => void;
  // Upozorenje "nije potvrđeno izvorom": otvara objašnjenje uz ikonicu.
  onUncited?: (anchor: { x: number; y: number }) => void;
}

function ChatMessageBase({ message, isLastBot = false, onLongPress, onCopy, onRegenerate, onDelete, onMore, onDetails, onUncited }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  if (message.role === 'user') {
    return (
      <Pressable style={styles.userRow} onLongPress={() => onLongPress?.(message)} delayLongPress={350}>
        <View style={styles.userColumn}>
          {/* Prilozi poslani uz poruku: kartice iznad teksta, kao na slici 24. */}
          {message.attachments?.map((a) => (
            <AttachmentCard key={a.id} name={a.name} kind={a.kind} />
          ))}
          {message.content ? (
            <View style={styles.userBubble}>
              <Text selectable style={styles.userText}>
                {message.content}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  const speed = badgeSpeed(message.meta);
  // Izvori se otvaraju dugmetom "Izvori" uz akcije ispod odgovora (modal kao na slici 20).
  const sources = message.sources ?? [];
  const uncited = message.meta?.webCheck === 'uncited';
  const trimmed = (message.meta?.contextTrimmed ?? 0) > 0;
  const canAct = message.id !== undefined;

  return (
    <View style={styles.botRow}>
      {message.reasoning ? <ThinkingBlock text={message.reasoning} live={false} /> : null}
      {message.tools?.map((tool) => (
        <ToolCard key={tool.callId} tool={tool} />
      ))}
      <Pressable onPress={() => onDetails?.(message)} disabled={!message.meta}>
        <Markdown text={message.content} />
      </Pressable>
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
          <Pressable
            style={styles.action}
            onPress={(e) => onMore?.(message, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
            hitSlop={6}
            accessibilityLabel="more">
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
          </Pressable>
          {canAct && sources.length > 0 ? (
            <Pressable style={styles.sourcesPill} onPress={() => setSourcesOpen(true)} accessibilityRole="button" accessibilityLabel={t('sourcesTitle')}>
              <View style={styles.stack}>
                {sources.slice(0, 3).map((src, i) => (
                  <View key={`${src.n}-${src.url}`} style={{ marginLeft: i === 0 ? 0 : -6, zIndex: 3 - i }}>
                    <SourceIcon domain={src.domain} size={18} ring />
                  </View>
                ))}
              </View>
              <Text style={styles.sourcesPillText}>{t('sourcesTitle')}</Text>
            </Pressable>
          ) : null}
          {speed ? (
            <Pressable style={styles.badge} onPress={() => onDetails?.(message)} accessibilityLabel={speed}>
              <Text style={styles.badgeText}>{speed}</Text>
            </Pressable>
          ) : null}
          {uncited ? (
            <Pressable
              style={styles.uncited}
              onPress={(e) => onUncited?.({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('webUncited')}>
              <Ionicons name="alert-circle-outline" size={13} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {canAct && sources.length > 0 ? (
        <BottomSheet visible={sourcesOpen} title={t('sourcesTitle')} onClose={() => setSourcesOpen(false)}>
          <ScrollView style={styles.sheetList}>
            {sources.map((src, i) => (
              <Pressable
                key={`${src.n}-${src.url}`}
                style={[styles.sheetRow, i > 0 && styles.sheetRowBorder]}
                onPress={() => void Linking.openURL(src.url)}
                accessibilityRole="link"
                accessibilityLabel={src.title}>
                <SourceIcon domain={src.domain} size={28} />
                <View style={styles.sheetText}>
                  <Text style={styles.sheetDomain} numberOfLines={1}>{src.domain}</Text>
                  <Text style={styles.sheetTitle} numberOfLines={2}>{src.title}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </BottomSheet>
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
    // Balon poslane poruke je uži: nešto preko polovine širine ekrana (kao na slici 24).
    userColumn: {
      maxWidth: '64%',
      alignItems: 'flex-end',
      gap: 6,
    },
    userBubble: {
      maxWidth: '100%',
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
      marginVertical: 16,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 10,
    },
    trimNote: {
      marginTop: 10,
      color: c.textSecondary,
      fontSize: Type.small,
      fontStyle: 'italic',
    },
    stack: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    sourcesPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginLeft: 8,
      height: 28,
    },
    sourcesPillText: {
      color: c.textSecondary,
      fontSize: 15,
    },
    sheetList: {
      maxHeight: 480,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      paddingVertical: 12,
    },
    sheetRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.separator,
    },
    sheetText: {
      flex: 1,
      gap: 3,
    },
    sheetDomain: {
      color: c.textSecondary,
      fontSize: 14,
    },
    sheetTitle: {
      color: c.text,
      fontSize: 16,
      lineHeight: 21,
    },
    action: {
      width: 24,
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
    badgeText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
  });
}
