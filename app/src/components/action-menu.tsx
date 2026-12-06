// Izbornik kartica uz red ili dugme (isti izgled kao u bočnom meniju): staklena kartica, ikone, opasna radnja crveno.
// Nije native modal: prekriva ekran providnim slojem, pa dodir van kartice zatvara izbornik.
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import type { Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface ActionItem {
  key: string;
  label: string;
  // Ionicons ime ili gotov čvor (npr. PinIcon).
  icon?: IconName;
  iconNode?: ReactNode;
  danger?: boolean;
  onPress: () => void;
}

interface Props {
  items: ActionItem[];
  // Naslov iznad stavki (npr. ime fajla), prigušen.
  header?: string;
  // Gornja ivica kartice i strana na kojoj se kartica poravnava.
  top: number;
  side: 'left' | 'right';
  onClose: () => void;
}

export function ActionMenu({ items, header, top, side, onClose }: Props) {
  const { colors, scheme } = useTheme();
  const styles = makeStyles(colors);
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.min(width - 24, 280);
  return (
    <View style={[styles.layer, { width, height }]}>
      <BlurView intensity={18} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[styles.card, { top, width: cardWidth }, side === 'left' ? { left: 12 } : { right: 12 }]}>
        <BlurView intensity={60} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        {header ? (
          <Text style={styles.header} numberOfLines={2}>
            {header}
          </Text>
        ) : null}
        {items.map((item) => (
          <Pressable
            key={item.key}
            style={styles.row}
            onPress={() => {
              onClose();
              item.onPress();
            }}>
            {item.iconNode ?? <Ionicons name={item.icon ?? 'ellipse-outline'} size={22} color={item.danger ? colors.danger : colors.text} />}
            <Text style={[styles.text, item.danger && { color: colors.danger }]}>{item.label}</Text>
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
    },
    card: {
      position: 'absolute',
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: c.surface,
      paddingVertical: 6,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 18,
      height: 52,
    },
    text: {
      fontSize: 17,
      color: c.text,
    },
    header: {
      fontSize: 15,
      color: c.textSecondary,
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 8,
    },
  });
}
