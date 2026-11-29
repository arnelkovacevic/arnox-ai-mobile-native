// Zajednički donji modal (bottom sheet) za modale Alati i Model. Nije native modal: iscrtava se
// preko ekrana, pa je isti na telefonu i na webu. Bez novih boja: koristi teme.
import { useMemo, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({ visible, title, onClose, children }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <BlurView intensity={35} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Pressable style={styles.close} onPress={onClose} hitSlop={8} accessibilityLabel="close">
              <Ionicons name="close" size={18} color={colors.icon} />
            </Pressable>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.close} />
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: Radius.card,
      borderTopRightRadius: Radius.card,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 28,
      gap: 6,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: c.border,
      marginBottom: 6,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    close: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.surfaceHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: Type.title,
      fontWeight: '600',
      color: c.text,
      textAlign: 'center',
      flex: 1,
    },
  });
}
