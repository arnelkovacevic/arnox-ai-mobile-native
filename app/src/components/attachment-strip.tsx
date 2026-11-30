// Traka priloga iznad unosa: ime, veličina, stranice ili redovi, i brisanje (uz potvrdu u chat-screen).
// Dok se prilog obrađuje, prikazuje se spinner. Ako model ne vidi prilog, kaže se zašto.
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { AttachmentRow } from '@/db/conversations';
import { formatBytes, unitsLabel } from '@/chat/attachments-state';

interface Props {
  items: AttachmentRow[];
  attaching: boolean;
  modelCannotSee: boolean;
  onRemove: (row: AttachmentRow) => void;
}

export function AttachmentStrip({ items, attaching, modelCannotSee, onRemove }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (items.length === 0 && !attaching) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {attaching ? (
          <View style={styles.chip}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={styles.meta}>{t('attachUploading')}</Text>
          </View>
        ) : null}
        {items.map((a) => {
          const units = unitsLabel(a.kind, a.units);
          return (
            <View key={a.id} style={styles.chip}>
              <Ionicons name="document-text-outline" size={16} color={colors.icon} />
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text style={styles.meta}>{`${formatBytes(a.size)} · ${t(units.key, { count: String(units.count) })}`}</Text>
              </View>
              <Pressable onPress={() => onRemove(a)} hitSlop={8} accessibilityLabel={a.name}>
                <Ionicons name="close" size={16} color={colors.textSecondary} />
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      {modelCannotSee && items.length > 0 ? <Text style={styles.note}>{t('attachToolOff')}</Text> : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    wrap: {
      paddingHorizontal: 12,
      paddingBottom: 6,
      gap: 4,
    },
    row: {
      gap: 8,
      paddingVertical: 2,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      maxWidth: 260,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: Radius.pill,
      backgroundColor: c.surfaceHigh,
    },
    text: {
      flexShrink: 1,
    },
    name: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
    meta: {
      color: c.textSecondary,
      fontSize: 12,
    },
    note: {
      color: c.textSecondary,
      fontSize: Type.small,
      paddingHorizontal: 4,
    },
  });
}
