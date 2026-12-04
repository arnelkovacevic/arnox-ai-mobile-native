// Projekti: lista (kartice) ili prazno stanje. Logo lijevo, naslov u sredini, plus desno (kao na slici 37).
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RoundHeaderButton } from '@/components/settings-ui';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';
import { useOwner, useProjects } from '@/projects/use-projects';

export default function ProjectsScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const { owner } = useOwner();
  const projects = useProjects(owner);

  // Dvije kolone: margine 16 sa obje strane, razmak 12 između kartica.
  const cardWidth = (width - 32 - 12) / 2;

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <View style={styles.side}>
          <RoundHeaderButton icon="chevron-back" onPress={() => router.back()} label={t('back')} />
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {t('navProjects')}
        </Text>
        <View style={[styles.side, styles.sideEnd]}>
          <Pressable style={styles.glass} onPress={() => router.push('/projects/new')} accessibilityLabel={t('projectNew')}>
            <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Ionicons name="add" size={26} color={colors.icon} />
          </Pressable>
        </View>
      </View>

      {projects.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="folder-outline" size={40} color={colors.icon} />
          </View>
          <Text style={styles.emptyTitle}>{t('projectsEmptyTitle')}</Text>
          <Text style={styles.emptyText}>{t('projectsEmptyText')}</Text>
          <Pressable style={styles.pill} onPress={() => router.push('/projects/new')}>
            <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <Text style={styles.pillText}>{t('projectNew')}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: bottom + 24 }]}>
          {projects.map((p) => (
            <Pressable
              key={String(p.id)}
              style={[styles.card, { width: cardWidth }]}
              onPress={() => router.push({ pathname: '/projects/[id]', params: { id: String(p.id) } })}>
              <Ionicons name="folder-outline" size={26} color={colors.icon} />
              <Text style={styles.cardName} numberOfLines={2}>
                {p.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: c.bg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    side: {
      width: 96,
      height: 44,
      justifyContent: 'center',
    },
    sideEnd: {
      alignItems: 'flex-end',
    },
    title: {
      flex: 1,
      textAlign: 'center',
      fontSize: 20,
      fontWeight: '600',
      color: c.text,
    },
    glass: {
      width: 44,
      height: 44,
      borderRadius: 22,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 8,
    },
    card: {
      height: 140,
      borderRadius: 22,
      backgroundColor: c.surface,
      padding: 16,
      justifyContent: 'space-between',
    },
    cardName: {
      fontSize: 18,
      fontWeight: '600',
      color: c.text,
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 80,
    },
    emptyIcon: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 22,
    },
    emptyTitle: {
      fontSize: 22,
      fontWeight: '600',
      color: c.text,
      textAlign: 'center',
      marginBottom: 8,
    },
    emptyText: {
      fontSize: 16,
      color: c.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
      marginBottom: 26,
    },
    pill: {
      height: 56,
      minWidth: 220,
      borderRadius: 28,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 28,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    pillText: {
      fontSize: 18,
      fontWeight: '600',
      color: c.text,
    },
  });
}
