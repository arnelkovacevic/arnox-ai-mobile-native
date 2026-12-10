// Unos u dva stanja (kao na slikama 8 i 9):
// - nefokusiran: jedna pilula: "+" lijevo, tekst, mikrofon i dugme desno;
// - fokusiran (ili ima teksta): kartica: tekst gore, dole "+", naziv modela, mikrofon i slanje.
// "+" otvara modal za dodavanje (slika 10). Mikrofon snima glas, pa se tekst upisuje u polje (slike 42 do 44).
// Dok se snima, traka zamjenjuje unos: odustani, talasi, stop i pošalji (slika 43).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, TextInput, View, Text } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { messageLength } from '@/chat/attachments-state';
import { modelIconFor, type ModelIconKind } from '@/chat/model-icon';
import { modelLabel } from '@/api/models';
import { ModelIcon } from '@/components/model-icons';
import { useDialog, useToast } from '@/components/overlays';
import { getFlag } from '@/storage/settings';
import { useVoiceInput, type VoiceErrorKey } from '@/voice/use-voice-input';
import { WAVE_BARS } from '@/voice/levels';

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
  const toast = useToast();
  const dialog = useDialog();
  const [focused, setFocused] = useState(false);
  const hasText = value.trim().length > 0;
  const expanded = focused || hasText || editing;
  const len = messageLength(value);

  // Glas: snimanje i upis teksta. Mikrofon se ne prikazuje u web pregledniku (nema pristupa snimanju ovdje).
  // Mikrofon se prikazuje ako je glas dopušten u postavkama (Postavke → Glas) i nije web.
  const micVisible = Platform.OS !== 'web' && getFlag('voiceAllowed', true);
  // Bez dozvole za mikrofon: dijalog sa dugmetom za postavke telefona (poruka u traci nestane prebrzo).
  const onVoiceError = useCallback(
    (key: VoiceErrorKey) => {
      if (key !== 'voicePermission') {
        toast.show(t(key));
        return;
      }
      void dialog
        .confirm({
          title: t('voiceMicLabel'),
          message: t('voiceNeedPermission'),
          confirmText: t('voiceOpenSettings'),
          cancelText: t('cancel'),
        })
        .then((ok) => {
          if (ok) void Linking.openSettings();
        });
    },
    [dialog, toast, t]
  );
  const voice = useVoiceInput(onVoiceError);
  const voiceActive = voice.phase !== 'idle';
  // Tekst iz glasa dodaje se na kraj postojećeg teksta (bez gubitka onoga što je već upisano).
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  // "Pošalji" tokom snimanja: tekst se upiše, pa se odmah šalje (kad se polje ažurira).
  const pendingSendRef = useRef(false);
  useEffect(() => {
    if (pendingSendRef.current && value.trim().length > 0) {
      pendingSendRef.current = false;
      onSend();
    }
  }, [value, onSend]);

  const insertVoiceText = (text: string) => {
    const current = valueRef.current;
    onChangeText(current.trim() ? `${current.replace(/\s+$/, '')} ${text}` : text);
  };
  const onMicPress = () => {
    void voice.start();
  };
  const onVoiceStop = async () => {
    const text = await voice.stop();
    if (text) insertVoiceText(text);
  };
  const onVoiceSend = async () => {
    pendingSendRef.current = true;
    const text = await voice.stop();
    if (text) insertVoiceText(text);
    else pendingSendRef.current = false;
  };
  // Kad je snimanje u toku, talasi su uvijek punih WAVE_BARS stupaca (prazna mjesta su tiha).
  const bars = [...Array(Math.max(0, WAVE_BARS - voice.levels.length)).fill(0.05), ...voice.levels];

  const micButton = micVisible ? (
    <Pressable style={styles.mic} onPress={onMicPress} accessibilityLabel={t('voiceStart')}>
      <Ionicons name="mic-outline" size={22} color={colors.icon} />
    </Pressable>
  ) : null;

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
        {voiceActive ? (
          <View style={styles.voiceRow}>
            <Pressable
              style={[styles.voiceRound, voice.phase === 'transcribing' && styles.disabled]}
              onPress={() => void voice.cancel()}
              disabled={voice.phase === 'transcribing'}
              accessibilityLabel={t('voiceCancel')}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
            <View style={styles.bars}>
              {bars.map((level, i) => (
                <View key={`bar-${i}`} style={[styles.bar, { height: 6 + level * 30 }]} />
              ))}
            </View>
            {voice.phase === 'recording' ? (
              <Pressable style={styles.voiceRound} onPress={() => void onVoiceStop()} accessibilityLabel={t('voiceStop')}>
                <Ionicons name="square" size={14} color={colors.text} />
              </Pressable>
            ) : (
              <View style={styles.voiceRound} accessibilityLabel={t('voiceTranscribing')}>
                <ActivityIndicator color={colors.textSecondary} />
              </View>
            )}
            <Pressable
              style={[styles.sendButton, voice.phase !== 'recording' && styles.disabled]}
              onPress={() => void onVoiceSend()}
              disabled={voice.phase !== 'recording'}
              accessibilityLabel={t('send')}>
              <Ionicons name="arrow-up" size={18} color={colors.accentText} />
            </Pressable>
          </View>
        ) : null}
        {!voiceActive ? (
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

          {!expanded ? micButton : null}
          {!expanded ? sendButton : null}
        </View>
        ) : null}

        {!voiceActive && expanded ? (
          <View style={styles.bottomRow}>
            <Pressable style={styles.plus} onPressIn={onPlus} accessibilityLabel={t('plusTitle')}>
              <Ionicons name="add" size={22} color={colors.icon} />
            </Pressable>
            <Pressable style={styles.modelChip} onPressIn={onModel} accessibilityLabel={t('modelSheetTitle')}>
              {modelIconFor(model) ? <ModelIcon kind={modelIconFor(model) as ModelIconKind} size={14} /> : null}
              <Text style={styles.modelText} numberOfLines={1}>
                {modelLabel(model)}
              </Text>
              <Ionicons name="chevron-down" size={12} color={colors.textSecondary} />
            </Pressable>
            <View style={styles.spacer} />
            {len.showCounter ? (
              <Text style={[styles.counter, len.tooLong && styles.warnText]}>
                {t('attachCounter', { chars: String(len.chars), max: '8000' })}
              </Text>
            ) : null}
            {micButton}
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
    voiceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 4,
      paddingHorizontal: 2,
    },
    voiceRound: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.surfaceHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bars: {
      flex: 1,
      height: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
    },
    bar: {
      width: 3,
      borderRadius: 2,
      backgroundColor: c.text,
      opacity: 0.85,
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
