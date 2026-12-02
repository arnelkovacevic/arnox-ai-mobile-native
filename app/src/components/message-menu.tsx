// Izbornik poruke (tri tačkice ispod odgovora), kao na slici 21: zamućena pozadina i kartica uz dugme.
// Nije native modal, pa ostaje ispod dijaloga i toasta kao i ostali slojevi aplikacije.
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';

export interface MessageMenuItem {
  key: string;
  label: string;
  icon:
    | 'information-circle-outline'
    | 'download-outline'
    | 'refresh-outline'
    | 'globe-outline'
    | 'create-outline'
    | 'arrow-undo-outline'
    | 'trash-outline';
  onPress: () => void;
  // Crvena stavka (npr. brisanje), dolje u izborniku.
  destructive?: boolean;
}

interface Props {
  // Gornji red u kartici (npr. "Danas, 8:30"); može biti null.
  header: string | null;
  // Tačka na koju je korisnik dodirnuo (dugme ispod poruke), u koordinatama ekrana.
  anchor: { x: number; y: number };
  items: MessageMenuItem[];
  onClose: () => void;
}

const CARD_WIDTH = 280;
const ROW_HEIGHT = 50;

export function MessageMenu({ header, anchor, items, onClose }: Props) {
  const { colors, scheme } = useTheme();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const styles = makeStyles(colors);
  const cardBg = scheme === 'dark' ? 'rgba(28, 28, 30, 0.72)' : 'rgba(255, 255, 255, 0.8)';

  // Kartica se poravnava desno do dugmeta i ostaje u vidljivom dijelu ekrana.
  // Visina zaglavlja raste sa dužinom teksta (okvirno 34 znaka po redu).
  const headerHeight = header ? Math.ceil(header.length / 34) * 20 + 16 : 8;
  const cardHeight = headerHeight + items.length * ROW_HEIGHT + 8;
  const left = Math.max(12, Math.min(anchor.x - CARD_WIDTH + 40, width - CARD_WIDTH - 12));
  const topPos = Math.max(top + 8, Math.min(anchor.y + 10, height - bottom - cardHeight - 100));

  return (
    <View style={[styles.layer, { width, height }]}>
      <BlurView intensity={30} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose} accessibilityLabel="close-menu" />
      <View style={[styles.card, { left, top: topPos, width: CARD_WIDTH, backgroundColor: cardBg }]}>
        <BlurView intensity={70} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        {header ? <Text style={styles.header}>{header}</Text> : <View style={{ height: 8 }} />}
        {items.map((item) => (
          <Pressable
            key={item.key}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={item.onPress}
            accessibilityRole="button">
            <Ionicons name={item.icon} size={20} color={item.destructive ? colors.danger : colors.text} />
            <Text style={[styles.label, item.destructive && { color: colors.danger }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    layer: {
      position: 'absolute',
      left: 0,
      top: 0,
      zIndex: 60,
    },
    dim: {
      backgroundColor: 'rgba(0, 0, 0, 0.18)',
    },
    card: {
      position: 'absolute',
      borderRadius: 26,
      overflow: 'hidden',
      paddingVertical: 6,
      paddingHorizontal: 6,
    },
    header: {
      color: c.textSecondary,
      fontSize: 14,
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 8,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      height: ROW_HEIGHT,
      paddingHorizontal: 12,
      borderRadius: 16,
    },
    rowPressed: {
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
    },
    label: {
      color: c.text,
      fontSize: 17,
    },
  });
}
