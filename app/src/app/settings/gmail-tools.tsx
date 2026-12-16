// Ekran "Gmail alati" (kao na screenshotima 31–32) i donji prozor za dozvolu jednog alata (screenshot 33).
// Dozvole: Blokirano (sakriven), Traži odobrenje (zadano), Dozvoli uvijek. Čuvaju se na serveru.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { BottomSheet } from '@/components/bottom-sheet';
import { RoundHeaderButton, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { GmailLogo } from '@/components/gmail-logo';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { CalendarApiError } from '@/api/calendar';
import { getGmailTools, setGmailToolMode, type GmailToolMode, type GmailToolRow } from '@/api/gmail';
import { GMAIL_TOOL_NAMES, gmailToolTitleKey } from '@/gmail/tools-list';

const MODES: GmailToolMode[] = ['blocked', 'ask', 'always'];
const MODE_KEY: Record<GmailToolMode, TKey> = { blocked: 'gmailModeBlocked', ask: 'gmailModeAsk', always: 'gmailModeAlways' };
const MODE_SUB: Record<GmailToolMode, TKey> = { blocked: 'gmailModeBlockedSub', ask: 'gmailModeAskSub', always: 'gmailModeAlwaysSub' };
// Kratke oznake u listi (kao na screenshotu), prevedene u i18n.
const MODE_SHORT: Record<GmailToolMode, TKey> = { blocked: 'gmailModeBlockedShort', ask: 'gmailModeAskShort', always: 'gmailModeAlwaysShort' };

function errorKey(err: unknown): TKey {
  if (err instanceof CalendarApiError) {
    if (err.code === 'network' || err.code === 'timeout') return 'profileNetwork';
    if (err.code === 'unauthorized') return 'calUnauthorized';
  }
  return 'errorGeneric';
}

export default function GmailToolsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [rows, setRows] = useState<GmailToolRow[] | null>(null);
  // Abecedni redoslijed po prevedenom nazivu.
  const sortedTools = useMemo(
    () => [...GMAIL_TOOL_NAMES].sort((a, b) => t(gmailToolTitleKey(a)).localeCompare(t(gmailToolTitleKey(b)))),
    [t]
  );
  const titleOf = (name: (typeof GMAIL_TOOL_NAMES)[number]) => t(gmailToolTitleKey(name));
  const [selected, setSelected] = useState<GmailToolRow | null>(null);

  const load = useCallback(async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setRows(await getGmailTools(url, token));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      load().catch((err) => toast.show(t(errorKey(err)), 'error'));
    }, 0);
    return () => clearTimeout(id);
  }, [load, toast, t]);

  // Mijenja dozvolu jednog alata; na grešku vraća stanje sa servera.
  const setMode = async (name: string, mode: GmailToolMode) => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setSelected(null);
    try {
      const updated = await setGmailToolMode(url, token, name, mode);
      setRows((prev) => (prev ? prev.map((r) => (r.name === updated.name ? updated : r)) : prev));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      await load().catch(() => undefined);
    }
  };

  const check = <Ionicons name="checkmark" size={20} color={colors.accent} />;
  const byName = new Map((rows ?? []).map((r) => [r.name, r]));

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('gmailTitle')}
        leftIcon="chevron-back"
        onLeft={() => router.back()}
        right={<RoundHeaderButton icon="refresh" label={t('gmailRefresh')} onPress={() => void load()} />}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <View style={[styles.card, { marginHorizontal: 16, marginBottom: 12 }]}>
          {sortedTools.map((name, i) => {
            const row = byName.get(name);
            return (
              <Pressable
                key={name}
                disabled={!row}
                onPress={() => row && setSelected(row)}
                style={[styles.row, i < sortedTools.length - 1 && styles.rowBorder]}
                accessibilityRole="button"
              >
                <GmailLogo size={20} />
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{titleOf(name)}</Text>
                </View>
                <Text style={styles.rowValue}>{row ? t(MODE_SHORT[row.mode]) : ''}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </Pressable>
            );
          })}
        </View>
        {rows === null ? <Text style={[styles.rowSubtitle, { paddingHorizontal: 20 }]}>{t('gmailToolsHint')}</Text> : null}
      </ScrollView>

      <BottomSheet visible={selected !== null} title={selected ? titleOf(selected.name as (typeof GMAIL_TOOL_NAMES)[number]) : ''} onClose={() => setSelected(null)}>
        {selected
          ? MODES.map((m, i) => (
              <Pressable
                key={m}
                onPress={() => void setMode(selected.name, m)}
                style={[styles.row, i < MODES.length - 1 && styles.rowBorder]}
                accessibilityRole="button"
              >
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{t(MODE_KEY[m])}</Text>
                  <Text style={styles.rowSubtitle}>{t(MODE_SUB[m])}</Text>
                </View>
                {selected.mode === m ? check : null}
              </Pressable>
            ))
          : null}
      </BottomSheet>
    </View>
  );
}
