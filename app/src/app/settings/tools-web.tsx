// Stranica "Pretraga na webu" (Postavke → Alati → Pretraga na webu) u dvije sekcije.
// Dopuštenje: Nikad / Pitaj svaki put / Uvijek (kao kod kalendara). Kada koristi web: Automatski (model odlučuje
// kad mu treba) / Uvijek (za aktuelne podatke uvijek ide na web). Postavke se čuvaju na serveru odmah.
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getToolSettings, saveToolSettings, ToolsApiError, type ToolSettings, type WebAccess, type WebUse } from '@/api/tools';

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

  // Učitavanje postavki sa servera kad se stranica otvori.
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
