// Ekran "Pozicija" (konektor, iOS i Android): samo dozvola za čitanje (nikad / pitaj / uvijek).
// Postavka se čuva na serveru odmah; pozicija se očitava samo kad korisnik pita, bez praćenja u pozadini.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { CalendarApiError, type CalendarMode } from '@/api/calendar';
import { getLocationState, saveLocationState, type LocationSettings } from '@/api/location';
import { locationAccess, requestLocationAccess } from '@/location/native';
import type { CalendarAccess } from '@/calendar/native';

const MODE_KEY: Record<CalendarMode, TKey> = { never: 'calNever', ask: 'calAsk', always: 'calAlways' };
const MODES: CalendarMode[] = ['never', 'ask', 'always'];

function errorKey(err: unknown): TKey {
  if (err instanceof CalendarApiError) {
    if (err.code === 'network' || err.code === 'timeout') return 'profileNetwork';
    if (err.code === 'unauthorized') return 'calUnauthorized';
    if (err.code === 'invalid') return 'calInvalid';
  }
  return 'errorGeneric';
}

export default function LocationScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [access, setAccess] = useState<CalendarAccess>('undetermined');
  const [state, setState] = useState<LocationSettings | null>(null);

  // Dozvola i postavke sa servera (kad se ekran otvori).
  const load = useCallback(async () => {
    const current = await locationAccess();
    const granted = current === 'granted' ? current : await requestLocationAccess();
    setAccess(granted);
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setState(await getLocationState(url, token));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      load().catch((err) => toast.show(t(errorKey(err)), 'error'));
    }, 0);
    return () => clearTimeout(id);
  }, [load, toast, t]);

  // Snima odmah; na grešku vraća stanje sa servera.
  const setMode = async (mode: CalendarMode) => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token || !state) return;
    setState({ ...state, read_mode: mode });
    try {
      setState(await saveLocationState(url, token, { read_mode: mode }));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      setState(await getLocationState(url, token).catch(() => null));
    }
  };

  const check = <Ionicons name="checkmark" size={20} color={colors.accent} />;

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('locTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('locTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {access !== 'granted' ? (
          <Section footer={t('locPermissionHint')}>
            <Row label={t('calOpenSettings')} chevron onPress={() => void Linking.openSettings()} last />
          </Section>
        ) : null}

        {state ? (
          <Section title={t('calReadAccess')} footer={t('locFooter')}>
            {MODES.map((m, i) => (
              <Row
                key={`l-${m}`}
                label={t(MODE_KEY[m])}
                right={state.read_mode === m ? check : undefined}
                chevron={false}
                onPress={() => void setMode(m)}
                last={i === MODES.length - 1}
              />
            ))}
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
