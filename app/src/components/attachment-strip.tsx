// Traka priloga iznad unosa: kartice priloga koji čekaju slanje (kao na slici 23), sa dugmetom za uklanjanje
// (uz potvrdu u chat-screen). Dok se prilog obrađuje, prikazuje se kartica sa spinnerom.
// Kad se poruka pošalje, prilozi se prikazuju uz poruku, pa traka ostaje prazna.
import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AttachmentCard } from '@/components/attachment-card';
import { Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { AttachmentRow } from '@/db/conversations';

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
          <View style={[styles.uploading, { backgroundColor: colors.surfaceHigh }]}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={styles.meta}>{t('attachUploading')}</Text>
          </View>
        ) : null}
        {items.map((a) => (
          <AttachmentCard key={a.id} name={a.name} kind={a.kind} serverId={a.serverId} onRemove={() => onRemove(a)} />
        ))}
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
      paddingVertical: 6,
      paddingHorizontal: 4,
    },
    uploading: {
      width: 124,
      minHeight: 96,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      padding: 12,
    },
    meta: {
      color: c.textSecondary,
      fontSize: 12,
      textAlign: 'center',
    },
    note: {
      color: c.textSecondary,
      fontSize: Type.small,
      paddingHorizontal: 4,
    },
  });
}
