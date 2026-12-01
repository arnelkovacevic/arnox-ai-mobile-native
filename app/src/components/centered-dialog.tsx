// Centrirani dijalog (zajednički za unos koda/adrese i QR kod). Pozadina se blago zamućuje, a dijalog je
// na sredini ekrana i pomjera se kad se otvori tastatura. Zatvara se X-om ili dodirom na pozadinu.
import type { ReactNode } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Radius, Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  // Opciono: minimalna visina (npr. za skener). Bez nje dijalog ima visinu sadržaja.
  minHeight?: number;
}

export function CenteredDialog({ visible, title, onClose, children, minHeight }: Props) {
  const { colors, scheme } = useTheme();

  // Zatvoreno: ništa se ne iscrtava.
  if (!visible) return null;

  return (
    <View style={styles.root}>
      {/* Pozadina: blago zamućenje. Dodir na nju zatvara dijalog. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close">
        <BlurView intensity={40} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      </Pressable>
      <KeyboardAvoidingView style={styles.center} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} pointerEvents="box-none">
        <View style={[styles.card, { backgroundColor: colors.surface }, minHeight !== undefined ? { minHeight } : null]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeButton} accessibilityLabel="close">
              <Ionicons name="close" size={18} color={colors.icon} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: Dimensions.get('window').height * 0.9,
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
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
