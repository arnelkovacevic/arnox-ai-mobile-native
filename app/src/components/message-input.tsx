// Unos u dva stanja (kao na slikama 8 i 9):
// - nefokusiran: jedna pilula: "+" lijevo, tekst, mikrofon i dugme desno;
// - fokusiran (ili ima teksta): kartica: tekst gore, dole "+", naziv modela, mikrofon i slanje.
// "+" otvara modal za dodavanje (slika 10). Glas i prilozi su prikazani, a još nisu aktivni.
// TextInput ostaje na istoj poziciji u stablu u oba stanja, pa tastatura ne nestaje.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, Text } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { messageLength } from '@/chat/attachments-state';
import { modelIconFor } from '@/chat/model-icon';
import { ModelIcon } from '@/components/model-icons';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy?: boolean;
  editing?: boolean;
  onCancelEdit?: () => void;
  model: string;
  onPlus: () => void;
  onModel: () => void;
}

export function MessageInput({
  value,
  onChangeText,
  onSend,
  onStop,
  busy = false,
  editing = false,
  onCancelEdit,
  model,
  onPlus,
  onModel,
}: Props) {
  const { bottom } = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);
  const hasText = value.trim().length > 0;
  const expanded = focused || hasText || editing;
  const len = messageLength(value);

  const sendButton = busy ? (
    <Pressable style={styles.sendButton} onPress={onStop} accessibilityLabel={t('chatStop')}>
      <Ionicons name="stop" size={16} color={colors.accentText} />
    </Pressable>
  ) : hasText ? (
    <Pressable
      style={[styles.sendButton, len.tooLong && styles.disabled]}
      onPress={len.tooLong ? undefined : onSend}
      disabled={len.tooLong}
      accessibilityLabel={t('send')}>
      <Ionicons name="arrow-up" size={18} color={colors.accentText} />
    </Pressable>
  ) : (
    <Pressable disabled style={[styles.sendButton, styles.disabled]} accessibilityLabel={t('voiceSoon')}>
      <Ionicons name="pulse" size={18} color={colors.accentText} />
    </Pressable>
  );

  // Plutajuća staklena kapsula (kao na referentnoj slici): bez pozadine trake, pa se vidi da lebdi iznad dna.
  return (
    <View style={[styles.wrap, { paddingBottom: focused ? 8 : bottom + 8 }]}>
      {editing ? (
        <View style={styles.editRow}>
          <Text style={styles.editText}>{t('editingHint')}</Text>
          <Pressable onPress={onCancelEdit} hitSlop={8} accessibilityLabel={t('cancel')}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      {len.tooLong ? <Text style={styles.warn}>{t('attachTooLong')}</Text> : null}

      <View style={[styles.box, expanded && styles.boxExpanded]}>
        {/* Staklo: zamućenje sadržaja iza kapsule + blago obojena površina. */}
        <BlurView intensity={60} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: `${colors.surface}B3` }]} />
        <View style={styles.inner}>
        <View style={styles.topRow}>
          {!expanded ? (
            <Pressable style={styles.plus} onPressIn={onPlus} accessibilityLabel={t('plusTitle')}>
              <Ionicons name="add" size={22} color={colors.icon} />
            </Pressable>
          ) : null}

          <TextInput
            placeholder={t('messagePlaceholder')}
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            multiline
          />

          {!expanded ? (
            <Pressable disabled style={styles.mic} accessibilityLabel={t('voiceSoon')}>
              <Ionicons name="mic-outline" size={22} color={colors.textSecondary} />
            </Pressable>
          ) : null}
          {!expanded ? sendButton : null}
        </View>

        {expanded ? (
          <View style={styles.bottomRow}>
            <Pressable style={styles.plus} onPressIn={onPlus} accessibilityLabel={t('plusTitle')}>
              <Ionicons name="add" size={22} color={colors.icon} />
            </Pressable>
            <Pressable style={styles.modelChip} onPressIn={onModel} accessibilityLabel={t('modelSheetTitle')}>
              {modelIconFor(model) ? <ModelIcon kind={modelIconFor(model) as 'gemma' | 'qwen'} size={14} /> : null}
              <Text style={styles.modelText} numberOfLines={1}>
                {model}
              </Text>
              <Ionicons name="chevron-down" size={12} color={colors.textSecondary} />
            </Pressable>
            <View style={styles.spacer} />
            {len.showCounter ? (
              <Text style={[styles.counter, len.tooLong && styles.warnText]}>
                {t('attachCounter', { chars: String(len.chars), max: '8000' })}
              </Text>
            ) : null}
            <Pressable disabled style={styles.mic} accessibilityLabel={t('voiceSoon')}>
              <Ionicons name="mic-outline" size={22} color={colors.textSecondary} />
            </Pressable>
            {sendButton}
          </View>
        ) : null}
        </View>
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    editRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: 16,
      marginBottom: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: Radius.pill,
      backgroundColor: c.surfaceHigh,
    },
    editText: {
      color: c.textSecondary,
      fontSize: Type.small,
      flex: 1,
      marginRight: 8,
    },
    wrap: {
      paddingTop: 6,
      paddingHorizontal: 12,
    },
    box: {
      minHeight: 52,
      borderRadius: 26,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    boxExpanded: {
      borderRadius: 26,
    },
    inner: {
      paddingHorizontal: 6,
      paddingVertical: 4,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    spacer: {
      flex: 1,
    },
    plus: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    input: {
      flex: 1,
      maxHeight: 140,
      color: c.text,
      fontSize: Type.body,
      paddingVertical: 10,
      paddingHorizontal: 4,
    },
    modelChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      maxWidth: '55%',
      height: 32,
      paddingHorizontal: 12,
      borderRadius: Radius.pill,
      backgroundColor: c.surfaceHigh,
    },
    modelText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '500',
    },
    mic: {
      width: 36,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    disabled: {
      opacity: 0.5,
    },
    warn: {
      marginHorizontal: 16,
      marginBottom: 4,
      color: c.danger,
      fontSize: Type.small,
    },
    warnText: {
      color: c.danger,
    },
    counter: {
      color: c.textSecondary,
      fontSize: Type.small,
      marginRight: 6,
    },
  });
}
