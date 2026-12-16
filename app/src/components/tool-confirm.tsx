// Sadržaj prozora dozvole alata: obojena pločica alata i kartica sa argumentima. Dugi sadržaj (npr. tekst
// e-maila) se skroluje. Tekstovi dolaze spremni kroz props, a prozor i dugmad su iz overlays.tsx.
import type { ComponentProps } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GmailLogo } from '@/components/gmail-logo';
import { Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import type { ConfirmKind } from '@/chat/tool-confirm';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Iste boje pločica kao u Personalizaciji.
const TILE: Record<Exclude<ConfirmKind, 'mail'>, { icon: IconName; bg: string; color: string }> = {
  calendar: { icon: 'calendar', bg: '#FFFFFF', color: '#E5484D' },
  reminders: { icon: 'list', bg: '#FFFFFF', color: '#FF9F0A' },
  contacts: { icon: 'people', bg: '#34C759', color: '#FFFFFF' },
  location: { icon: 'location', bg: '#FFFFFF', color: '#1E7BE6' },
  web: { icon: 'globe-outline', bg: '#FFFFFF', color: '#1E7BE6' },
  generic: { icon: 'construct', bg: '#8E8E93', color: '#FFFFFF' },
};

export function ToolBadge({ kind }: { kind: ConfirmKind }) {
  if (kind === 'mail') {
    return (
      <View style={[styles.badge, { backgroundColor: '#FFFFFF' }]}>
        <GmailLogo size={40} />
      </View>
    );
  }
  const tile = TILE[kind];
  return (
    <View style={[styles.badge, { backgroundColor: tile.bg }]}>
      <Ionicons name={tile.icon} size={30} color={tile.color} />
    </View>
  );
}

export interface ToolCardRow {
  icon: string;
  label: string;
  value: string;
}

export function ToolCard({ headline, rows }: { headline: ToolCardRow | null; rows: ToolCardRow[] }) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  if (!headline && rows.length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceHigh, maxHeight: height * 0.42 }]}>
      <ScrollView contentContainerStyle={styles.cardBody}>
        {headline ? (
          <View style={styles.head}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{headline.label}</Text>
            <Text style={[styles.headValue, { color: colors.text }]}>{headline.value}</Text>
          </View>
        ) : null}
        {rows.map((row, i) => (
          <View
            key={`${row.label}-${i}`}
            style={[styles.row, (headline !== null || i > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
            <Ionicons name={row.icon as IconName} size={20} color={colors.textSecondary} />
            <View style={styles.rowText}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{row.label}</Text>
              <Text style={[styles.value, { color: colors.text }]}>{row.value}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  card: {
    borderRadius: 18,
    marginTop: 4,
    overflow: 'hidden',
  },
  cardBody: {
    paddingHorizontal: 16,
  },
  head: {
    paddingVertical: 14,
    gap: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontSize: Type.small,
  },
  headValue: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 24,
  },
  value: {
    fontSize: Type.body,
    fontWeight: '500',
  },
});
