// Centrirani dijalog (zajednički za unos koda/adrese, QR kod i izbor modela). Pozadina se blago zamućuje,
// a dijalog je na sredini prostora IZNAD tastature. Visinu tastature mjerimo sami, pa isto radi na iOS-u i Androidu.
// Zatvara se X-om ili dodirom na pozadinu.
import type { ReactNode } from 'react';
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Radius, Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import { useKeyboardHeight } from '@/components/use-keyboard-height';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  // Opciono: minimalna visina (npr. za skener). Bez nje dijalog ima visinu sadržaja.
  minHeight?: number;
}

// Razmak između dijaloga i gornje ivice tastature (da stane "malo iznad" nje).
const KEYBOARD_GAP = 24;

export function CenteredDialog({ visible, title, onClose, children, minHeight }: Props) {
  const { colors, scheme } = useTheme();
  const keyboardHeight = useKeyboardHeight();

  // Zatvoreno: ništa se ne iscrtava.
  if (!visible) return null;

  const windowHeight = Dimensions.get('window').height;
  // Prostor iznad tastature: dijalog je centriran u njemu, a ne preko tastature.
  const space = windowHeight - keyboardHeight;
  const lift = keyboardHeight > 0 ? keyboardHeight + KEYBOARD_GAP : 0;

  return (
    <View style={styles.root}>
      {/* Pozadina: blago zamućenje. Dodir na nju zatvara dijalog. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close">
        <BlurView intensity={40} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      </Pressable>
      <View style={[styles.center, { paddingBottom: lift }]} pointerEvents="box-none">
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, maxHeight: space * 0.9 },
            minHeight !== undefined ? { minHeight: Math.min(minHeight, space * 0.9) } : null,
          ]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
            {/* Staklen X (isti kao u donjem prozoru). */}
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeButton} accessibilityLabel="close">
              <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
              <Ionicons name="close" size={18} color={colors.icon} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 100,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: Radius.card,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: Type.title,
    fontWeight: '600',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#3A3A3C',
  },
});
