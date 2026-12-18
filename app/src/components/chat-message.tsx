// Jedna poruka. Korisnik: zaobljeni mjehur desno (dugi pritisak: uredi, obriši, riavvolgi).
// Model: markdown lijevo, ispod reda akcija (kopiraj, ponovo generiši, obriši, još) i značka brzine.
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import type { Message } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';
import { Markdown } from '@/components/markdown';
import { ThinkingBlock } from '@/components/thinking-block';
import { useSources } from '@/components/sources-sheet';
import { SourceIcon } from '@/components/source-icon';
import { noticeForMessageStatus } from '@/chat/job-view';
import { AttachmentCard } from '@/components/attachment-card';
import { badgeSpeed } from '@/chat/metrics';
import { useI18n } from '@/i18n';
import { ToolUsedRows } from '@/components/tool-used-rows';

interface Props {
  message: Message;
  isLastBot?: boolean;
  // Dugi pritisak na korisničku poruku: prima tačku dodira (izbornik se otvara uz poruku).
  onLongPress?: (message: Message, anchor: { x: number; y: number }) => void;
  onCopy?: (message: Message) => void;
  // Čitanje odgovora naglas; "speaking" znači da se ova poruka upravo čita.
  onSpeak?: (message: Message) => void;
  speaking?: boolean;
  onRegenerate?: (message: Message) => void;
  onDelete?: (message: Message) => void;
  // Dugme za izbornik prima tačku dodira, pa se izbornik otvara uz dugme.
  onMore?: (message: Message, anchor: { x: number; y: number }) => void;
  onDetails?: (message: Message) => void;
  // Upozorenje "nije potvrđeno izvorom": otvara objašnjenje uz ikonicu.
  onUncited?: (anchor: { x: number; y: number }) => void;
}

function ChatMessageBase({ message, isLastBot = false, onLongPress, onCopy, onSpeak, speaking = false, onRegenerate, onDelete, onMore, onDetails, onUncited }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Prozor izvora je na nivou ekrana (SourcesProvider), ne ovdje: lista poruka bi ga sakrila.
  const sourcesApi = useSources();

  if (message.role === 'user') {
    return (
      <Pressable
        style={styles.userRow}
        onLongPress={(e) => onLongPress?.(message, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
        delayLongPress={350}>
        <View style={styles.userColumn}>
          {/* Prilozi poslani uz poruku: kartice iznad teksta, kao na slici 24. */}
          {message.attachments?.map((a) => (
            <AttachmentCard key={a.id} name={a.name} kind={a.kind} serverId={a.serverId} />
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
  const notice = noticeForMessageStatus(message.meta?.status);

  return (
    <View style={styles.botRow}>
      {/* Korišteni alati: red iznad odgovora, klik otvara detalje. */}
      <ToolUsedRows tools={message.tools ?? []} />
      {message.reasoning ? <ThinkingBlock text={message.reasoning} live={false} /> : null}
      {/* Tekst: bez dodira (dugo držanje služi za označavanje). Detalji se otvaraju preko tok/s oznake. */}
      <View>
        <Markdown text={message.content} />
      </View>
      {/* Istek vremena ili greška: obavještenje i pokušaj ponovo (djelimičan tekst ostaje iznad). */}
      {notice ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{t(notice === 'timeout' ? 'msgTimeoutNotice' : 'msgErrorNotice')}</Text>
          <Pressable onPress={() => onRegenerate?.(message)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.noticeAction}>{t('msgTryAgain')}</Text>
          </Pressable>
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
          {message.content ? (
            <Pressable style={styles.action} onPress={() => onSpeak?.(message)} hitSlop={6} accessibilityLabel={t(speaking ? 'actSpeakStop' : 'actSpeak')}>
              <Ionicons name={speaking ? 'stop-circle-outline' : 'volume-medium-outline'} size={18} color={speaking ? colors.accent : colors.textSecondary} />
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
            <Pressable style={styles.sourcesPill} onPress={() => sourcesApi.open(sources)} accessibilityRole="button" accessibilityLabel={t('sourcesTitle')}>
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
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
      backgroundColor: c.surfaceHigh,
    },
    noticeText: {
      flex: 1,
      color: c.textSecondary,
      fontSize: 14,
    },
    noticeAction: {
      color: c.accent,
      fontSize: 14,
      fontWeight: '600',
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
