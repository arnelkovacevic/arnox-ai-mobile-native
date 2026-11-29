// Modal "+" (slika 10): galerija, kamera i datoteka (uskoro), autorizacija i uređaj, alati (ono što
// je dostupno), konektori i Skills (uskoro). Alati su prekidači po alatu, kao i ranije.
import { useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { toolRows } from '@/chat/tools-state';
import type { WebMode } from '@/db/conversations';
import { getServerUrl } from '@/storage/settings';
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
}

const WEB_MODES: WebMode[] = ['off', 'auto', 'always'];

type Styles = ReturnType<typeof makeStyles>;

function Group({ children, styles }: { children: ReactNode; styles: Styles }) {
  return <View style={styles.group}>{children}</View>;
}

function Line({
  icon,
  label,
  value,
  disabled,
  chevron,
  switchValue,
  onSwitch,
  badge,
  last,
  styles,
  colors,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value?: string;
  disabled?: boolean;
  chevron?: boolean;
  switchValue?: boolean;
  onSwitch?: (on: boolean) => void;
  badge?: string;
  last?: boolean;
  styles: Styles;
  colors: Palette;
}) {
  return (
    <View style={[styles.line, !last && styles.lineBorder]}>
      <Ionicons name={icon} size={20} color={disabled ? colors.textSecondary : colors.icon} />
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
      {chevron ? <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} /> : null}
    </View>
  );
}

// Tri načina pretrage na webu (isključeno, auto, uvijek) kao segmentirani izbor.
function WebModeControl({
  value,
  disabled,
  onChange,
  styles,
  colors,
  labels,
}: {
  value: WebMode;
  disabled: boolean;
  onChange: (mode: WebMode) => void;
  styles: Styles;
  colors: Palette;
  labels: Record<WebMode, string>;
}) {
  return (
    <View style={[styles.segment, disabled && { opacity: 0.5 }]}>
      {WEB_MODES.map((mode) => {
        const active = value === mode;
        return (
          <Pressable
            key={mode}
            disabled={disabled}
            onPress={() => onChange(mode)}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            style={[styles.segmentItem, active && { backgroundColor: colors.accent }]}>
            <Text style={[styles.segmentText, active && { color: colors.accentText }]}>{labels[mode]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PlusSheet({ visible, onClose, masterOn, supportsTools, toolsOff, onMaster, onTool, webMode, onWebMode }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const rows = toolRows(masterOn, supportsTools, toolsOff, webMode);
  const webLabels: Record<WebMode, string> = { off: t('webOff'), auto: t('webAuto'), always: t('webAlways') };
  const device = getServerUrl();
  const comingSoon = t('comingSoonShort');

  return (
    <BottomSheet visible={visible} title={t('plusTitle')} onClose={onClose}>
      <Group styles={styles}>
        <Line icon="images-outline" label={t('plusGallery')} badge={comingSoon} disabled styles={styles} colors={colors} />
        <Line icon="camera-outline" label={t('plusCamera')} badge={comingSoon} disabled styles={styles} colors={colors} />
        <Line icon="document-outline" label={t('plusFile')} badge={comingSoon} disabled last styles={styles} colors={colors} />
      </Group>

      <Group styles={styles}>
        <Line icon="shield-checkmark-outline" label={t('plusAuth')} value={t('plusAuthAsk')} disabled styles={styles} colors={colors} />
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
          label={t('toolsMaster')}
          badge={supportsTools ? undefined : t('toolsNoSupport')}
          switchValue={masterOn && supportsTools}
          onSwitch={onMaster}
          disabled={!supportsTools}
          styles={styles}
          colors={colors}
        />
        {rows.map((r, index) => {
          const last = index === rows.length - 1;
          if (r.key === 'web') {
            // Pretraga na webu: prekidač je izbor načina (isključeno / auto / uvijek) ispod naziva.
            return (
              <View key={r.key} style={[styles.webLine, !last && styles.lineBorder]}>
                <View style={styles.line}>
                  <Ionicons name="globe-outline" size={20} color={r.disabled ? colors.textSecondary : colors.icon} />
                  <View style={styles.lineText}>
                    <Text style={[styles.label, r.disabled && styles.muted]}>{t(r.labelKey)}</Text>
                  </View>
                </View>
                <WebModeControl value={webMode} disabled={r.disabled} onChange={onWebMode} styles={styles} colors={colors} labels={webLabels} />
                <Text style={styles.hint}>{t('webHint')}</Text>
              </View>
            );
          }
          return (
            <Line
              key={r.key}
              icon={r.key === 'now' ? 'time-outline' : 'calculator-outline'}
              label={t(r.labelKey)}
              badge={r.comingSoon ? comingSoon : undefined}
              switchValue={r.on}
              onSwitch={(on) => onTool(r.key, on)}
              disabled={r.disabled}
              last={last}
              styles={styles}
              colors={colors}
            />
          );
        })}
      </Group>

      <Group styles={styles}>
        <Line icon="git-network-outline" label={t('plusConnectors')} value={comingSoon} chevron disabled styles={styles} colors={colors} />
        <Line icon="document-text-outline" label={t('plusSkills')} value={comingSoon} chevron disabled last styles={styles} colors={colors} />
      </Group>
    </BottomSheet>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    webLine: {
      paddingVertical: 10,
      gap: 8,
    },
    segment: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      marginLeft: 32,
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
      marginLeft: 32,
      color: c.textSecondary,
      fontSize: Type.small,
    },
    group: {
      backgroundColor: c.bg,
      borderRadius: Radius.card,
      marginTop: 10,
      paddingHorizontal: 14,
    },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 52,
      paddingVertical: 8,
    },
    lineBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.separator,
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
  });
}
