// Ekran "Podsjetnici" (konektor, iPhone i Android): dozvola za čitanje i pisanje i lista za pisanje.
// Postavke se čuvaju na serveru odmah; podsjetnici ostaju na telefonu. Na Androidu se koristi kalendar "Podsjetnici".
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
import { getRemindersState, saveRemindersState, type RemindersSettings } from '@/api/reminders';
import { remindersAccess, requestRemindersAccess, listReminderLists } from '@/calendar/reminders-native';
import type { CalendarAccess } from '@/calendar/native';
import type { PhoneCalendar } from '@/calendar/bridge-logic';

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

export default function RemindersScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [access, setAccess] = useState<CalendarAccess>('undetermined');
  const [lists, setLists] = useState<PhoneCalendar[]>([]);
  const [state, setState] = useState<RemindersSettings | null>(null);

  // Dozvola, liste podsjetnika s telefona i postavke sa servera (kad se ekran otvori).
  const load = useCallback(async () => {
    const current = await remindersAccess();
    const granted = current === 'granted' ? current : await requestRemindersAccess();
    setAccess(granted);
    if (granted !== 'granted') return;
    setLists(await listReminderLists());
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setState(await getRemindersState(url, token));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      load().catch((err) => toast.show(t(errorKey(err)), 'error'));
    }, 0);
    return () => clearTimeout(id);
  }, [load, toast, t]);

  // Snima odmah; na grešku vraća stanje sa servera.
  const persist = async (next: RemindersSettings) => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setState(next);
    try {
      setState(await saveRemindersState(url, token, next));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      setState(await getRemindersState(url, token).catch(() => null));
    }
  };

  const setMode = (key: 'read_mode' | 'write_mode', mode: CalendarMode) => {
    if (!state) return;
    void persist({ ...state, [key]: mode });
  };

  // Lista za pisanje: izabrana, ili prva koja se može mijenjati (zadano).
  const writable = lists.filter((l) => l.allowsModifications);
  const writeList = writable.find((l) => l.title === state?.write_list) ?? writable[0];

  const check = <Ionicons name="checkmark" size={20} color={colors.accent} />;

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('remTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('remTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {access !== 'granted' ? (
          <Section footer={t('remPermissionHint')}>
            <Row label={t('calOpenSettings')} chevron onPress={() => void Linking.openSettings()} last />
          </Section>
        ) : null}

        {state ? (
          <>
            <Section title={t('calReadAccess')} footer={Platform.OS === 'ios' ? t('remIosHint') : t('remAndroidHint')}>
              {MODES.map((m, i) => (
                <Row
                  key={`r-${m}`}
                  label={t(MODE_KEY[m])}
                  right={state.read_mode === m ? check : undefined}
                  chevron={false}
                  onPress={() => setMode('read_mode', m)}
                  last={i === MODES.length - 1}
                />
              ))}
            </Section>

            <Section title={t('calWriteAccess')}>
              {MODES.map((m, i) => (
                <Row
                  key={`w-${m}`}
                  label={t(MODE_KEY[m])}
                  right={state.write_mode === m ? check : undefined}
                  chevron={false}
                  onPress={() => setMode('write_mode', m)}
                  last={i === MODES.length - 1}
                />
              ))}
            </Section>

            {writable.length > 0 ? (
              <Section title={t('remWriteList')}>
                {writable.map((l, index, arr) => (
                  <Row
                    key={`l-${l.id}`}
                    label={l.title}
                    subtitle={l.sourceName || undefined}
                    right={writeList?.id === l.id ? check : undefined}
                    chevron={false}
                    onPress={() => void persist({ ...state, write_list: l.title })}
                    last={index === arr.length - 1}
                  />
                ))}
              </Section>
            ) : null}

            {access === 'granted' && lists.length === 0 ? (
              <Section>
                <Row label={t('remNoLists')} disabled last />
              </Section>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
