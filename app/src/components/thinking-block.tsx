// Sklopivi blok "Razmišljanje": tekst razmišljanja modela. Tokom razmišljanja otvoren i uživo;
// kad odgovor završi, sklopljen. Samo prikaz, nije dio odgovora.
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';

interface Props {
  text: string;
  live: boolean;
}

export function ThinkingBlock({ text, live }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Dok traje razmišljanje: otvoren, osim ako ga korisnik ručno sklopi. Kad završi: sklopljen.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? live;

  if (!text.trim()) return null;

  return (
    <View style={styles.card}>
      <Pressable style={styles.header} onPress={() => setUserOpen(!open)} accessibilityLabel={t('thinkingLabel')}>
        <Ionicons name="bulb-outline" size={15} color={colors.textSecondary} />
        <Text style={styles.title}>{t('thinkingLabel')}</Text>
        {live ? (
          <View style={styles.row}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={styles.meta}>{t('thinkingLive')}</Text>
          </View>
        ) : (
          <Text style={styles.meta}>{t('thinkingDone')}</Text>
        )}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <Text selectable style={styles.body}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: Radius.button,
      marginBottom: 8,
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    title: {
      flex: 1,
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    meta: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    body: {
      color: c.textSecondary,
      fontSize: Type.small,
      lineHeight: 18,
      paddingHorizontal: 12,
      paddingBottom: 10,
    },
  });
}
