// Ekran "Kalendar" (konektor, samo iOS i Android): dozvole za čitanje, pisanje i brisanje, zadani kalendar za pisanje
// i lista kalendara sa telefona po nalogu. Postavke se čuvaju na serveru odmah; događaji ostaju na telefonu.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getCalendarState, saveCalendarState, CalendarApiError, isSelected, type CalendarMode, type CalendarServerState, type SelectionRow } from '@/api/calendar';
import { calendarAccess, listCalendars, requestCalendarAccess, type CalendarAccess } from '@/calendar/native';
import { groupCalendars, defaultWriteCalendar, isUnavailable, type CalendarItem } from '@/calendar/groups';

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

export default function CalendarScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const [access, setAccess] = useState<CalendarAccess>('undetermined');
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [state, setState] = useState<CalendarServerState | null>(null);

  // Učitavanje dozvole, kalendara s telefona i postavki sa servera (kad se ekran otvori).
  const load = useCallback(async () => {
    const current = await calendarAccess();
    const granted = current === 'granted' ? current : await requestCalendarAccess();
    setAccess(granted);
    if (granted !== 'granted') return;
    const list = await listCalendars();
    setItems(list);
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setState(await getCalendarState(url, token));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => {
      load().catch((err) => toast.show(t(errorKey(err)), 'error'));
    }, 0);
    return () => clearTimeout(id);
  }, [load, toast, t]);

  // Snima novo stanje odmah; na grešku vraća prethodno stanje sa servera.
  const persist = async (next: CalendarServerState) => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    setState(next);
    try {
      setState(await saveCalendarState(url, token, next));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      setState(await getCalendarState(url, token).catch(() => null));
    }
  };

  const setMode = (key: 'read_mode' | 'write_mode' | 'delete_mode', mode: CalendarMode) => {
    if (!state) return;
    void persist({ ...state, settings: { ...state.settings, [key]: mode } });
  };

  // Zadani kalendar za pisanje: ako nije izabran, uzima se Gmail ili prvi koji se može mijenjati.
  const writeTarget = (() => {
    const chosen = state?.settings.write_calendar;
    const chosenAccount = state?.settings.write_account;
    const found = items.find((i) => i.title === chosen && i.sourceName === chosenAccount);
    return found ?? defaultWriteCalendar(items);
  })();

  const setWriteCalendar = (item: CalendarItem) => {
    if (!state) return;
    void persist({ ...state, settings: { ...state.settings, write_account: item.sourceName, write_calendar: item.title } });
  };

  // Uključivanje ili isključivanje kalendara u izboru.
  const toggleCalendar = (item: CalendarItem) => {
    if (!state) return;
    const now = isSelected(state.selection, item);
    const rest = state.selection.filter((r) => !(r.account_name === item.sourceName && r.calendar_name === item.title));
    const row: SelectionRow = { account_name: item.sourceName, calendar_name: item.title, enabled: !now };
    void persist({ ...state, selection: [...rest, row] });
  };

  const check = <Ionicons name="checkmark" size={20} color={colors.accent} />;

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('calTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('calTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {access !== 'granted' ? (
          <Section footer={t('calPermissionHint')}>
            <Row label={t('calOpenSettings')} chevron onPress={() => void Linking.openSettings()} last />
          </Section>
        ) : null}

        {state ? (
          <>
            <Section title={t('calReadAccess')}>
              {MODES.map((m, i) => (
                <Row
                  key={`r-${m}`}
                  label={t(MODE_KEY[m])}
                  right={state.settings.read_mode === m ? check : undefined}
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
                  right={state.settings.write_mode === m ? check : undefined}
                  chevron={false}
                  onPress={() => setMode('write_mode', m)}
                  last={i === MODES.length - 1}
                />
              ))}
            </Section>

            <Section title={t('calDeleteAccess')} footer={t('calDeleteHint')}>
              {MODES.map((m, i) => (
                <Row
                  key={`d-${m}`}
                  label={t(MODE_KEY[m])}
                  right={state.settings.delete_mode === m ? check : undefined}
                  chevron={false}
                  onPress={() => setMode('delete_mode', m)}
                  last={i === MODES.length - 1}
                />
              ))}
            </Section>

            {writeTarget ? (
              <Section title={t('calWriteCalendar')}>
                {items
                  .filter((i) => i.allowsModifications)
                  .map((i, index, arr) => (
                    <Row
                      key={`wc-${i.sourceName}-${i.title}`}
                      label={i.title}
                      subtitle={i.sourceName}
                      right={writeTarget.id === i.id ? check : undefined}
                      chevron={false}
                      onPress={() => setWriteCalendar(i)}
                      last={index === arr.length - 1}
                    />
                  ))}
              </Section>
            ) : null}

            {groupCalendars(items).map((group) => (
              <Section key={group.key} title={group.key}>
                {group.items.map((i, index) => (
                  <Row
                    key={`c-${i.sourceName}-${i.title}`}
                    label={i.title}
                    right={isSelected(state.selection, i) ? check : undefined}
                    chevron={false}
                    onPress={() => toggleCalendar(i)}
                    last={index === group.items.length - 1}
                  />
                ))}
              </Section>
            ))}

            {state.selection.some((r) => isUnavailable(r.calendar_name, r.account_name, items)) ? (
              <Section title={t('calUnavailableTitle')} footer={t('calUnavailableHint')}>
                {state.selection
                  .filter((r) => isUnavailable(r.calendar_name, r.account_name, items))
                  .map((r, index, arr) => (
                    <Row
                      key={`u-${r.account_name}-${r.calendar_name}`}
                      label={r.calendar_name}
                      subtitle={t('calUnavailable')}
                      last={index === arr.length - 1}
                    />
                  ))}
              </Section>
            ) : null}

            {access === 'granted' && items.length === 0 ? (
              <Text style={{ color: colors.textSecondary, paddingHorizontal: 20 }}>{t('calNoCalendars')}</Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
