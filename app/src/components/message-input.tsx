// Polje za unos u obliku pilule. Dok odgovor stiže, desno je dugme Stop (zaustavlja zahtjev).
// Glas (mikrofon i talasasto dugme) je prikazan ali nije aktivan do M9. Prilozi nisu u M3.
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';

interface Props {
  onSend: (text: string) => void;
  onStop: () => void;
  busy?: boolean;
}

export function MessageInput({ onSend, onStop, busy = false }: Props) {
  const [message, setMessage] = useState('');
  const { bottom } = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const hasText = message.trim().length > 0;

  // Kad je tastatura otvorena, donji razmak je mali (unos ide tačno iznad tastature).
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const send = () => {
    if (!hasText || busy) return;
    onSend(message);
    setMessage('');
  };

  return (
    <BlurView
      intensity={60}
      tint={scheme === 'dark' ? 'dark' : 'light'}
      style={{ paddingBottom: keyboardOpen ? 8 : bottom + 8, paddingTop: 8 }}>
      <View style={styles.pill}>
        <Pressable style={styles.plus} disabled accessibilityLabel={t('voiceSoon')}>
          <Ionicons name="add" size={22} color={colors.textSecondary} />
        </Pressable>

        <TextInput
          placeholder={t('messagePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
          value={message}
          onChangeText={setMessage}
          multiline
        />

        {busy ? (
          <Pressable style={styles.sendButton} onPress={onStop} accessibilityLabel={t('chatStop')}>
            <Ionicons name="stop" size={18} color={colors.accentText} />
          </Pressable>
        ) : hasText ? (
          <Pressable style={styles.sendButton} onPress={send} accessibilityLabel={t('send')}>
            <Ionicons name="arrow-up" size={20} color={colors.accentText} />
          </Pressable>
        ) : (
          <>
            <Pressable disabled style={styles.mic} accessibilityLabel={t('voiceSoon')}>
              <Ionicons name="mic-outline" size={22} color={colors.textSecondary} />
            </Pressable>
            <Pressable disabled style={[styles.sendButton, styles.disabled]} accessibilityLabel={t('voiceSoon')}>
              <Ionicons name="pulse" size={20} color={colors.accentText} />
            </Pressable>
          </>
        )}
      </View>
    </BlurView>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 12,
      minHeight: 52,
      borderRadius: Radius.input,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      paddingLeft: 6,
      paddingRight: 6,
      gap: 4,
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
  });
}
