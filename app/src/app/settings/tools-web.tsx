// Stranica "Pretraga na webu" (Postavke → Alati → Pretraga na webu) u dvije sekcije.
// Dopuštenje: Nikad / Pitaj svaki put / Uvijek (kao kod kalendara). Kada koristi web: Automatski (model odlučuje
// kad mu treba) / Uvijek (za aktuelne podatke uvijek ide na web). Postavke se čuvaju na serveru odmah.
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getToolSettings, getWebUsage, saveToolSettings, ToolsApiError, type ToolSettings, type WebAccess, type WebUse, type WebUsage } from '@/api/tools';

// Boje brojača: zeleno do 80% besplatnog dijela, narandžasto do 100%, crveno iznad (plaća se).
const USAGE_OK = '#34C759';
const USAGE_WARN = '#FF9F0A';

// Datum GGGG-MM-DD u oblik D. M. GGGG. (isti za sva jezika).
function formatSince(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}. ${m}. ${y}.`;
}

function UsageCard({ usage }: { usage: WebUsage }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const ratio = usage.free > 0 ? usage.searches / usage.free : 0;
  const color = ratio > 1 ? colors.danger : ratio > 0.8 ? USAGE_WARN : USAGE_OK;
  return (
    <View style={usageStyles.wrap}>
      <View style={usageStyles.top}>
        <Text style={[usageStyles.count, { color }]}>{usage.searches}</Text>
        <Text style={[usageStyles.of, { color: colors.textSecondary }]}>{t('toolsUsageOf', { free: usage.free })}</Text>
      </View>
      <View style={[usageStyles.track, { backgroundColor: colors.surfaceHigh }]}>
        <View style={[usageStyles.fill, { width: `${Math.min(ratio, 1) * 100}%`, backgroundColor: color }]} />
      </View>
      <View style={usageStyles.bottom}>
        <Text style={[usageStyles.since, { color: colors.textSecondary }]}>{t('toolsUsageSince', { date: formatSince(usage.since) })}</Text>
        <Text style={[usageStyles.pct, { color: colors.textSecondary }]}>{Math.round(ratio * 100)}%</Text>
      </View>
    </View>
  );
}

const usageStyles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  count: { fontSize: 32, fontWeight: '700' },
  of: { fontSize: 15 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  since: { fontSize: 13, flexShrink: 1 },
  pct: { fontSize: 13 },
});

const ACCESS: { key: WebAccess; label: TKey }[] = [
  { key: 'never', label: 'calNever' },
  { key: 'ask', label: 'calAsk' },
  { key: 'always', label: 'calAlways' },
];

// Opis se mijenja uz izbor: prikazuje se samo ono što je trenutno izabrano.
const ACCESS_HINT: Record<WebAccess, TKey> = {
  never: 'toolsWebAccessNever',
  ask: 'toolsWebAccessAsk',
  always: 'toolsWebAccessAlways',
};

const USE_HINT: Record<WebUse, TKey> = {
  auto: 'toolsWebUseAuto',
  always: 'toolsWebUseAlways',
};

const USE: { key: WebUse; label: TKey }[] = [
  { key: 'auto', label: 'toolsModeAuto' },
  { key: 'always', label: 'toolsModeAlways' },
];

function errorKey(err: unknown): TKey {
  if (err instanceof ToolsApiError) {
    if (err.code === 'network' || err.code === 'timeout') return 'profileNetwork';
    if (err.code === 'unauthorized') return 'calUnauthorized';
  }
  return 'errorGeneric';
}

const dividerLocal = StyleSheet.create({
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginVertical: 14,
  },
});

export default function ToolsWebScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [state, setState] = useState<ToolSettings | null>(null);
  const [usage, setUsage] = useState<WebUsage | null>(null);

  // Učitavanje postavki i potrošnje sa servera kad se stranica otvori.
  useEffect(() => {
    let active = true;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        const s = await getToolSettings(url, token);
        if (active) setState(s);
      } catch (err) {
        toast.show(t(errorKey(err)), 'error');
      }
      // Brojač je dodatak: ako ne uspije, stranica radi bez kartice.
      try {
        const u = await getWebUsage(url, token);
        if (active) setUsage(u);
      } catch {
        // Bez kartice potrošnje.
      }
    })();
    return () => {
      active = false;
    };
  }, [toast, t]);

  // Promjena se odmah prikazuje i šalje serveru; na grešku se vraća stanje sa servera.
  const change = async (patch: Partial<ToolSettings>) => {
    if (!state) return;
    const next = { ...state, ...patch };
    setState(next);
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    try {
      setState(await saveToolSettings(url, token, next));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      try {
        setState(await getToolSettings(url, token));
      } catch {
        // Bez veze ostaje posljednje prikazano stanje.
      }
    }
  };

  const check = <Ionicons name="checkmark" size={20} color={colors.accent} />;
  // Razdjelna linija između sekcija.
  const dividerStyle = dividerLocal.divider;

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('toolsWebTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('toolsWebTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {usage ? (
          <>
            <Section title={t('toolsUsageTitle')} footer={t('toolsUsageFooter')}>
              <UsageCard usage={usage} />
            </Section>
            <View style={[dividerStyle, { backgroundColor: colors.separator }]} />
          </>
        ) : null}
        {state ? (
          <>
            <Section title={t('toolsWebAccessTitle')} footer={t(ACCESS_HINT[state.web_access])}>
              {ACCESS.map((a, i) => (
                <Row
                  key={a.key}
                  label={t(a.label)}
                  right={state.web_access === a.key ? check : undefined}
                  chevron={false}
                  onPress={() => void change({ web_access: a.key })}
                  last={i === ACCESS.length - 1}
                />
              ))}
            </Section>

            {/* Kada koristi web: sakriveno dok je dopuštenje "nikad" (model ne smije na web). */}
            {state.web_access !== 'never' ? (
              <>
                <View style={[dividerStyle, { backgroundColor: colors.separator }]} />
                <Section title={t('toolsWebUseTitle')} footer={t(USE_HINT[state.web_use])}>
                  {USE.map((u, i) => (
                    <Row
                      key={u.key}
                      label={t(u.label)}
                      right={state.web_use === u.key ? check : undefined}
                      chevron={false}
                      onPress={() => void change({ web_use: u.key })}
                      last={i === USE.length - 1}
                    />
                  ))}
                </Section>
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
