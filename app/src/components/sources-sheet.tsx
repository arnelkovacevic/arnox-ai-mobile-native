// Prozor "Izvori" (otvara se klikom na ikone izvora ispod odgovora). Prozor je na nivou ekrana chata
// (SourcesProvider), a ne unutar ćelije liste: tamo bi ga lista sakrila. Redovi imaju ikonu sajta, domen i naslov.
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BottomSheet } from '@/components/bottom-sheet';
import { SourceIcon } from '@/components/source-icon';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { SourceItem } from '@/api/chat';

interface SourcesApi {
  open: (sources: SourceItem[]) => void;
}

const SourcesContext = createContext<SourcesApi>({ open: () => undefined });

// Ekran chata: drži otvoren prozor sa izvorima i prikazuje ga iznad ostalog sadržaja.
export function SourcesProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<SourceItem[] | null>(null);
  return (
    <SourcesContext.Provider value={{ open: setSources }}>
      {children}
      <SourcesSheet sources={sources} onClose={() => setSources(null)} />
    </SourcesContext.Provider>
  );
}

// Poziva se iz poruke (klik na ikone izvora).
export function useSources(): SourcesApi {
  return useContext(SourcesContext);
}

function SourcesSheet({ sources, onClose }: { sources: SourceItem[] | null; onClose: () => void }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const list = sources ?? [];
  return (
    <BottomSheet visible={sources !== null} title={t('sourcesTitle')} onClose={onClose}>
      <View style={[styles.card, { backgroundColor: colors.surfaceHigh }]}>
        {list.map((src, i) => (
          <Pressable
            key={`${src.n}-${src.url}`}
            style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }, pressed && styles.pressed]}
            onPress={() => void Linking.openURL(src.url)}
            accessibilityRole="link"
            accessibilityLabel={src.title}>
            <SourceIcon domain={src.domain} size={36} ring />
            <View style={styles.text}>
              <Text style={[styles.domain, { color: colors.textSecondary }]} numberOfLines={1}>
                {src.domain}
              </Text>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {src.title}
              </Text>
            </View>
            <Ionicons name="open-outline" size={16} color={colors.textSecondary} />
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.card,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
    gap: 4,
  },
  domain: {
    fontSize: Type.small,
  },
  title: {
    fontSize: Type.body,
    lineHeight: 21,
  },
});
