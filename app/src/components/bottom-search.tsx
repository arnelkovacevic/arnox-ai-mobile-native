// Pretraga pri dnu ekrana (kao na slici 45): staklena pilula sa lupom, polje i X za brisanje.
// Diže se iznad tastature. X briše sve, a fokus ostaje u polju.
import { useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '@/components/use-keyboard-height';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}

export function BottomSearch({ value, onChangeText, placeholder }: Props) {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { width } = useWindowDimensions();
  const { colors, scheme } = useTheme();
  const { t } = useI18n();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={[styles.wrap, { bottom: keyboard > 0 ? keyboard + 8 : bottom + 12, width: width - 32 }]} pointerEvents="box-none">
      <View style={styles.search}>
        <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Ionicons name="search" size={18} color={colors.textSecondary} />
        <TextInput
          ref={ref}
          style={[styles.input, { color: colors.text }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder ?? t('searchPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          autoCorrect={false}
          returnKeyType="search"
        />
        {value.length > 0 ? (
          <Pressable
            hitSlop={10}
            accessibilityLabel={t('close')}
            onPress={() => {
              onChangeText('');
              ref.current?.focus();
            }}>
            <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    alignItems: 'center',
  },
  search: {
    height: 48,
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.4)',
  },
  input: {
    flex: 1,
    fontSize: 16,
  },
});
