// Kartica priloga kao na slici 23 i 24: ikona vrste gore lijevo, ime fajla dole.
// Ista kartica je u traci iznad unosa (sa dugmetom za uklanjanje) i u balonu poslane poruke.
import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import type { AttachmentRow } from '@/db/conversations';
import { useLocalImage } from '@/attachments/use-local-image';
import { useImageViewer } from '@/components/image-viewer';

// Ikona i boja po vrsti fajla (Excel zelena, PDF crvena, CSV siva).
const ICON: Record<AttachmentRow['kind'], { name: 'microsoft-excel' | 'file-pdf-box' | 'file-delimited-outline' | 'file-image-outline'; color: string }> = {
  image: { name: 'file-image-outline', color: '#5E5CE6' },
  xlsx: { name: 'microsoft-excel', color: '#1D9B4E' },
  pdf: { name: 'file-pdf-box', color: '#E5484D' },
  csv: { name: 'file-delimited-outline', color: '#8E8E93' },
};

interface Props {
  name: string;
  kind: AttachmentRow['kind'];
  // Id na serveru (za sliku: lokalna kopija i pregled).
  serverId?: number;
  // Dugme za uklanjanje (samo u traci iznad unosa).
  onRemove?: () => void;
}

export function AttachmentCard({ name, kind, serverId, onRemove }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const viewer = useImageViewer();
  const uri = useLocalImage(kind === 'image' ? serverId : undefined);
  if (kind === 'image') {
    // Slika bez imena (kao na screenshotu 35): samo slika, dodir otvara pregled.
    return (
      <View style={styles.imageWrap}>
        <Pressable onPress={() => serverId !== undefined && viewer.open(serverId)} accessibilityLabel={name} accessibilityRole="button">
          {uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover" /> : <View style={styles.imagePlaceholder} />}
        </Pressable>
        {onRemove ? (
          <Pressable onPress={onRemove} hitSlop={8} style={styles.remove} accessibilityLabel={`remove-${name}`}>
            <Ionicons name="close" size={14} color={colors.bg} />
          </Pressable>
        ) : null}
      </View>
    );
  }
  const icon = ICON[kind];
  return (
    <View style={styles.card} accessibilityLabel={name}>
      <MaterialCommunityIcons name={icon.name} size={28} color={icon.color} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} style={styles.remove} accessibilityLabel={`remove-${name}`}>
          <Ionicons name="close" size={14} color={colors.bg} />
        </Pressable>
      ) : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    imageWrap: {
      width: 96,
      height: 96,
    },
    image: {
      width: 96,
      height: 96,
      borderRadius: Radius.card,
    },
    imagePlaceholder: {
      width: 96,
      height: 96,
      borderRadius: Radius.card,
      backgroundColor: c.surfaceHigh,
    },
    card: {
      width: 124,
      minHeight: 96,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: Radius.card,
      backgroundColor: c.surfaceHigh,
      gap: 10,
    },
    name: {
      color: c.text,
      fontSize: Type.small,
      lineHeight: 17,
    },
    remove: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.text,
    },
  });
}
