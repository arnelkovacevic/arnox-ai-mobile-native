// Kartica poziva alata ispod odgovora modela: ime, trajanje i status. Sklopiva: argumenti, rezultat
// ili greška (crveno). Rezultat alata prikazuje se kao podatak, nikad se ne izvršava.
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import type { ToolView } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';

export function ToolCard({ tool }: { tool: ToolView }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const isError = tool.status === 'error';
  const running = tool.status === 'running';
  // Pretraga na webu: dok traje, vidi se samo red sa spinnerom. Kad završi, skriva se.
  // Izvori se prikazuju dole ispod odgovora (dugme Izvori), ne ovdje.
  if (tool.name === 'web_search') {
    if (!running) return null;
    return (
      <View style={styles.webRow}>
        <ActivityIndicator size="small" color={colors.textSecondary} />
        <Text style={styles.meta}>{t('webSearching')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, isError && styles.cardError]}>
      <Pressable style={styles.header} onPress={() => setOpen((v) => !v)} accessibilityLabel={tool.name}>
        <Ionicons name="construct-outline" size={15} color={isError ? colors.danger : colors.textSecondary} />
        <Text style={[styles.name, isError && styles.errorText]} numberOfLines={1}>
          {tool.name}
        </Text>
        {running ? (
          <View style={styles.row}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={styles.meta}>{t('toolRunning')}</Text>
          </View>
        ) : (
          <Text style={styles.meta}>
            {tool.durationMs !== null ? `${tool.durationMs} ms` : ''}
          </Text>
        )}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textSecondary} />
      </Pressable>

      {open ? (
        <View style={styles.body}>
          <Text style={styles.label}>{t('toolArgs')}</Text>
          <Text selectable style={styles.code}>
            {tool.args}
          </Text>
          {isError ? (
            <>
              <Text style={[styles.label, styles.errorText]}>{t('toolError')}</Text>
              <Text selectable style={[styles.code, styles.errorText]}>
                {tool.error}
              </Text>
            </>
          ) : tool.result !== null ? (
            <>
              <Text style={styles.label}>{t('toolResult')}</Text>
              <Text selectable style={styles.code}>
                {tool.result}
              </Text>
            </>
          ) : null}
        </View>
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
    cardError: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.danger,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    name: {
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
    errorText: {
      color: c.danger,
    },
    body: {
      paddingHorizontal: 12,
      paddingBottom: 10,
      gap: 4,
    },
    label: {
      color: c.textSecondary,
      fontSize: Type.small,
      marginTop: 4,
    },
    webRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 6,
      marginBottom: 8,
    },
    code: {
      fontFamily: 'Menlo',
      color: c.text,
      fontSize: 12,
      lineHeight: 17,
    },
  });
}
