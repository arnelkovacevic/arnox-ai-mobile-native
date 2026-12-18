// Lista cloud modela po provajderima (za izbor modela i Hub): zaglavlje s ikonom i imenom provajdera,
// ispod njegovi modeli u jednoj kartici.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CloudGroup } from '@/chat/phone-cloud';
import { ModelGlyph } from '@/components/model-glyph';
import { ProviderIcon } from '@/components/provider-icon';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';

interface Props {
  groups: CloudGroup[];
  // Trenutni model (označen kvačicom). Bez njega i bez onSelect lista je samo za pregled.
  selected?: string;
  onSelect?: (name: string) => void;
  // Pozadina kartica (zavisi od podloge: dijalog ili ekran).
  cardColor?: string;
}

export function CloudModelList({ groups, selected, onSelect, cardColor }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View>
      {groups.map((group) => (
        <View key={group.id}>
          <View style={styles.header}>
            <ProviderIcon icon={group.id} size={18} color={colors.icon} />
            <Text style={[styles.provider, { color: colors.text }]} numberOfLines={1}>{group.name}</Text>
            <Text style={[styles.count, { color: colors.textSecondary }]}>{group.models.length}</Text>
          </View>
          <View style={[styles.card, { backgroundColor: cardColor ?? colors.bg }]}>
            {group.models.map((m, index) => {
              const active = m.name === selected;
              const id = m.name.slice(group.id.length + 1);
              return (
                <Pressable
                  key={m.name}
                  disabled={!onSelect}
                  onPress={() => onSelect?.(m.name)}
                  style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
                  accessibilityLabel={m.displayName ?? id}
                >
                  <ModelGlyph id={id} size={22} />
                  <View style={styles.text}>
                    <Text style={[styles.name, { color: active ? colors.accent : colors.text }]} numberOfLines={2}>
                      {m.displayName ?? id}
                    </Text>
                    {m.displayName && m.displayName !== id ? (
                      <Text style={[styles.id, { color: colors.textSecondary }]} numberOfLines={1}>{id}</Text>
                    ) : null}
                  </View>
                  {m.supportsVision ? (
                    <Ionicons name="image-outline" size={17} color={colors.textSecondary} accessibilityLabel={t('modelTakesImages')} />
                  ) : null}
                  {active ? <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6, marginTop: 14, marginBottom: 6 },
  provider: { flex: 1, fontSize: Type.small, fontWeight: '700' },
  count: { fontSize: Type.small },
  card: { borderRadius: Radius.card, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 8 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: Type.body },
  id: { fontSize: 12 },
});
