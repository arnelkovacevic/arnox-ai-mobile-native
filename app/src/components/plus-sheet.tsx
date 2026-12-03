// Modal "+" (kao na referentnim slikama 14 i 15): grupe kartica sa prekidačima. Sadržaj se skroluje
// sam (zaglavlje sa X je uvijek vidljivo). "Dodaj datoteku" dodaje prilog. "Strumenti" je sekcija:
// glavni prekidač, a klik na red otvara listu pojedinačnih alata, svaki sa svojim prekidačem.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { toolRows, type ToolKey } from '@/chat/tools-state';
import type { WebMode } from '@/db/conversations';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getCalendarState } from '@/api/calendar';
import { getRemindersState } from '@/api/reminders';
import { calendarSummaryKey } from '@/calendar/summary';
import { BottomSheet } from '@/components/bottom-sheet';
import { useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  masterOn: boolean;
  supportsTools: boolean;
  toolsOff: string[];
  onMaster: (on: boolean) => void;
  onTool: (key: string, on: boolean) => void;
  webMode: WebMode;
  onWebMode: (mode: WebMode) => void;
  // Broj priloga razgovora (za "Ricerca negli allegati").
  attachmentCount: number;
  // Dodavanje datoteke (PDF ili CSV) iz modala.
  onAddFile: () => void;
  onAddGallery: () => void;
  onAddCamera: () => void;
  // Alati isključeni u postavkama (zaključani u meniju).
  locked?: ToolKey[];
  // Dopuštenje za web iz postavki (nikad / pitaj / uvijek), prikazuje se u redu "Autorizacija".
  webAccess?: 'never' | 'ask' | 'always';
}

type Styles = ReturnType<typeof makeStyles>;

// Oznake dopuštenja za web (iste kao kod kalendara).
const WEB_ACCESS_KEY: Record<'never' | 'ask' | 'always', TKey> = { never: 'calNever', ask: 'calAsk', always: 'calAlways' };


function Group({ children, styles }: { children: ReactNode; styles: Styles }) {
  return <View style={styles.group}>{children}</View>;
}

function Line({
  icon,
  label,
  value,
  disabled,
  chevron,
  expanded,
  onPress,
  switchValue,
  onSwitch,
  badge,
  last,
  indent,
  styles,
  colors,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value?: string;
  disabled?: boolean;
  chevron?: boolean;
  expanded?: boolean;
  onPress?: () => void;
  switchValue?: boolean;
  onSwitch?: (on: boolean) => void;
  badge?: string;
  last?: boolean;
  indent?: boolean;
  styles: Styles;
  colors: Palette;
}) {
  const body = (
    <>
      {icon ? <Ionicons name={icon} size={20} color={disabled ? colors.textSecondary : colors.icon} /> : null}
      <View style={styles.lineText}>
        <Text style={[styles.label, disabled && styles.muted]}>{label}</Text>
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      {onSwitch !== undefined ? (
        <Switch
          value={switchValue === true}
          disabled={disabled}
          onValueChange={onSwitch}
          trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      ) : null}
      {chevron ? (
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
      ) : null}
    </>
  );
  return (
    <View style={[styles.line, indent && styles.indent, !last && styles.lineBorder]}>
      {onPress ? (
        <Pressable style={styles.lineInner} onPress={onPress} disabled={disabled} accessibilityRole="button">
          {body}
        </Pressable>
      ) : (
        <View style={styles.lineInner}>{body}</View>
      )}
    </View>
  );
}

export function PlusSheet({
  visible,
  onClose,
  masterOn,
  supportsTools,
  toolsOff,
  onMaster,
  onTool,
  webMode,
  onWebMode,
  attachmentCount,
  onAddFile,
  onAddGallery,
  onAddCamera,
  locked = [],
  webAccess = 'ask',
}: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [connectorsOpen, setConnectorsOpen] = useState(false);
  // Stanje kalendarskog konektora (sa servera), učitava se kad se otvori lista konektora.
  const [calSummary, setCalSummary] = useState<TKey | null>(null);
  const [remSummary, setRemSummary] = useState<TKey | null>(null);
  const router = useRouter();
  useEffect(() => {
    if (!connectorsOpen || Platform.OS === 'web') return;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        const st = await getCalendarState(url, token);
        setCalSummary(calendarSummaryKey(st.settings.read_mode, st.settings.write_mode));
      } catch {
        // Bez veze ostaje zadnji prikaz.
      }
      try {
        const rem = await getRemindersState(url, token);
        setRemSummary(calendarSummaryKey(rem.read_mode, rem.write_mode));
      } catch {
        // Bez veze ostaje zadnji prikaz.
      }
    })();
  }, [connectorsOpen]);
  const rows = toolRows(masterOn, supportsTools, toolsOff, webMode, locked);
  const device = getServerUrl();
  const comingSoon = t('comingSoonShort');
  const master = masterOn && supportsTools;
  const byKey = (key: string) => rows.find((r) => r.key === key);
  // Web: zaključan u postavkama (dopuštenje "nikad") je isključen i ne može se uključiti iz razgovora.
  const webLocked = locked.includes('web');
  const webOn = byKey('web')?.on ?? webMode !== 'off';

  return (
    <BottomSheet visible={visible} title={t('plusTitle')} onClose={onClose}>
      <Group styles={styles}>
        <Line icon="images-outline" label={t('plusGallery')} onPress={onAddGallery} styles={styles} colors={colors} />
        <Line icon="camera-outline" label={t('plusCamera')} onPress={onAddCamera} styles={styles} colors={colors} />
        <Line
          icon="document-attach-outline"
          label={t('plusFile')}
          value={attachmentCount > 0 ? String(attachmentCount) : undefined}
          onPress={onAddFile}
          last
          styles={styles}
          colors={colors}
        />
      </Group>

      <Group styles={styles}>
        <Line icon="shield-checkmark-outline" label={t('plusAuth')} value={t(WEB_ACCESS_KEY[webAccess])} disabled styles={styles} colors={colors} />
        <Line
          icon="desktop-outline"
          label={t('plusDevice')}
          value={device ? new URL(device).host : t('serverNotSet')}
          disabled
          last
          styles={styles}
          colors={colors}
        />
      </Group>

      <Group styles={styles}>
        <Line
          icon="construct-outline"
          label={t('toolsSection')}
          badge={supportsTools ? undefined : t('toolsNoSupport')}
          switchValue={master}
          onSwitch={onMaster}
          disabled={!supportsTools}
          chevron
          expanded={toolsOpen}
          onPress={() => setToolsOpen((v) => !v)}
          last={!toolsOpen}
          styles={styles}
          colors={colors}
        />
        {toolsOpen ? (
          <>
            {(['now', 'calc'] as const).map((key) => {
              const r = byKey(key);
              if (!r) return null;
              return (
                <Line
                  key={key}
                  indent
                  icon={key === 'now' ? 'time-outline' : 'calculator-outline'}
                  label={t(r.labelKey)}
                  switchValue={r.on}
                  onSwitch={(on) => onTool(key, on)}
                  disabled={r.disabled}
                  styles={styles}
                  colors={colors}
                />
              );
            })}
            <View style={[styles.line, styles.indent, styles.lineBorder]}>
              <View style={styles.webBlock}>
                <View style={styles.lineInner}>
                  <Ionicons name="globe-outline" size={20} color={webOn ? colors.icon : colors.textSecondary} />
                  <View style={styles.lineText}>
                    <Text style={[styles.label, !webOn && styles.muted]}>{t('toolWeb')}</Text>
                  </View>
                  <Switch
                    value={webOn}
                    disabled={!master || webLocked}
                    onValueChange={(on) => onWebMode(on ? 'auto' : 'off')}
                    trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
            </View>
            {(() => {
              const r = byKey('attach');
              if (!r) return null;
              return (
                <Line
                  indent
                  last
                  icon="document-attach-outline"
                  label={t(r.labelKey)}
                  switchValue={r.on}
                  onSwitch={(on) => onTool('attach', on)}
                  disabled={r.disabled}
                  styles={styles}
                  colors={colors}
                />
              );
            })()}
          </>
        ) : null}
      </Group>

      <Group styles={styles}>
        {Platform.OS === 'web' ? (
          <Line icon="git-network-outline" label={t('plusConnectors')} value={comingSoon} chevron disabled styles={styles} colors={colors} />
        ) : (
          <Line
            icon="git-network-outline"
            label={t('plusConnectors')}
            chevron
            expanded={connectorsOpen}
            onPress={() => setConnectorsOpen((v) => !v)}
            last={!connectorsOpen}
            styles={styles}
            colors={colors}
          />
        )}
        {connectorsOpen && Platform.OS !== 'web' ? (
          // Kalendar i podsjetnici. Klik otvara postavke tog konektora.
          <>
            <Line
              indent
              icon="calendar-outline"
              label={t('connCalendar')}
              value={calSummary ? t(calSummary) : undefined}
              onPress={() => {
                onClose();
                router.push('/settings/calendar');
              }}
              styles={styles}
              colors={colors}
            />
            <Line
              indent
              last
              icon="alarm-outline"
              label={t('connReminders')}
              value={remSummary ? t(remSummary) : undefined}
              onPress={() => {
                onClose();
                router.push('/settings/reminders');
              }}
              styles={styles}
              colors={colors}
            />
          </>
        ) : null}
        <Line icon="document-text-outline" label={t('plusSkills')} value={comingSoon} chevron disabled last styles={styles} colors={colors} />
      </Group>
    </BottomSheet>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    group: {
      backgroundColor: c.bg,
      borderRadius: Radius.card,
      marginTop: 10,
      paddingHorizontal: 14,
    },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
    },
    lineInner: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
    },
    lineBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.separator,
    },
    indent: {
      paddingLeft: 30,
    },
    lineText: {
      flex: 1,
      gap: 2,
    },
    label: {
      color: c.text,
      fontSize: Type.body,
    },
    muted: {
      color: c.textSecondary,
    },
    value: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    badge: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    webBlock: {
      flex: 1,
      paddingVertical: 8,
      gap: 8,
    },
    segment: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      borderRadius: Radius.button,
      backgroundColor: c.surfaceHigh,
      padding: 2,
    },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 6,
      borderRadius: Radius.button - 2,
    },
    segmentText: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '600',
    },
    hint: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
  });
}
