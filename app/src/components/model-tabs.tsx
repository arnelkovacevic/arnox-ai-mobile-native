// Kartice modela: lokalni (ikona download) i cloud (ikona oblaka). Koriste ih modal za izbor i Hub.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { useMemo } from 'react';

export type ModelTab = 'local' | 'cloud';

export function ModelTabs({ value, onChange }: { value: ModelTab; onChange: (tab: ModelTab) => void }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const tabs: { key: ModelTab; icon: 'download-outline' | 'cloud-outline'; label: string }[] = [
    { key: 'local', icon: 'download-outline', label: t('modelTabLocal') },
    { key: 'cloud', icon: 'cloud-outline', label: t('modelTabCloud') },
  ];
  return (
    <View style={styles.row}>
      {tabs.map((tab) => {
        const active = value === tab.key;
        const color = active ? colors.accent : colors.textSecondary;
        return (
          <Pressable
            key={tab.key}
            style={[styles.tab, active && styles.tabActive]}
            onPress={() => onChange(tab.key)}
            accessibilityLabel={tab.label}
          >
            <Ionicons name={tab.icon} size={16} color={color} />
            <Text style={[styles.text, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 8,
    },
    tab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: Radius.card,
      backgroundColor: c.bg,
    },
    tabActive: {
      backgroundColor: c.surfaceHigh,
    },
    text: {
      fontSize: Type.body,
      fontWeight: '600',
    },
  });
}
