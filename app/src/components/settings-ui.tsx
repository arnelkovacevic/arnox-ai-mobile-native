// Zajednički gradivni blokovi za ekrane Postavki (kao u screenshotu): zaobljene kartice,
// redovi s ikonom, vrijednošću i strelicom, prekidači i polja za unos.
import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Layout, Radius, Type, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function useSettingsStyles() {
  const { colors } = useTheme();
  return useMemo(() => makeStyles(colors), [colors]);
}

export type SettingsStyles = ReturnType<typeof makeStyles>;

// Stakleno okruglo dugme (blur pozadina, tanka ivica) za gornju traku postavki.
function GlassRound({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  const { colors, scheme } = useTheme();
  const styles = useSettingsStyles();
  return (
    <Pressable style={styles.roundButton} onPress={onPress} accessibilityLabel={label}>
      <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Ionicons name={icon} size={20} color={colors.icon} />
    </Pressable>
  );
}

// Gornja traka: okrugli dugme lijevo, naslov u sredini, dugme ili prazno desno.
export function SettingsHeader({
  title,
  leftIcon,
  onLeft,
  right,
}: {
  title: string;
  leftIcon: IconName;
  onLeft: () => void;
  right?: ReactNode;
}) {
  const styles = useSettingsStyles();
  return (
    <View style={styles.header}>
      <GlassRound icon={leftIcon} onPress={onLeft} label={title} />
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {right ?? <View style={styles.roundPlaceholder} />}
    </View>
  );
}

export function RoundHeaderButton({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  return <GlassRound icon={icon} onPress={onPress} label={label} />;
}

// Odjeljak: naslov iznad, kartica, opis ispod.
export function Section({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const styles = useSettingsStyles();
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      <View style={styles.card}>{children}</View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}

interface RowProps {
  label: string;
  icon?: IconName;
  value?: string;
  subtitle?: string;
  onPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  last?: boolean;
  right?: ReactNode;
  // Obojena pločica iza ikone (kao konektori u tabelama): pozadina i boja simbola.
  iconTile?: { bg: string; color: string };
  // Gotov čvor za ikonu (npr. službeni logo), umjesto Ionicons imena.
  iconNode?: ReactNode;
}

export function Row({ label, icon, value, subtitle, onPress, chevron, danger, disabled, last, right, iconTile, iconNode }: RowProps) {
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const showChevron = chevron ?? Boolean(onPress);
  const body = (
    <>
      {iconNode ? (
        <View style={styles.rowIconTile}>{iconNode}</View>
      ) : icon && iconTile ? (
        <View style={[styles.rowIconTile, { backgroundColor: iconTile.bg }]}>
          <Ionicons name={icon} size={18} color={iconTile.color} />
        </View>
      ) : icon ? (
        <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.icon} style={styles.rowIcon} />
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, danger && styles.danger, disabled && styles.muted]}>{label}</Text>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {value ? (
        <Text style={[styles.rowValue, disabled && styles.muted]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {showChevron ? <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /> : null}
    </>
  );
  return (
    <View style={[styles.rowWrap, !last && styles.rowBorder]}>
      {onPress && !disabled ? (
        <Pressable style={styles.row} onPress={onPress}>
          {body}
        </Pressable>
      ) : (
        <View style={styles.row}>{body}</View>
      )}
    </View>
  );
}

export function ToggleRow({
  label,
  value,
  onChange,
  last,
}: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  return (
    <View style={[styles.rowWrap, !last && styles.rowBorder]}>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{label}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      </View>
    </View>
  );
}

export function InputRow({
  label,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboardType,
  last,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboardType?: 'default' | 'url';
  last?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  return (
    <View style={[styles.rowWrap, !last && styles.rowBorder]}>
      <View style={styles.row}>
        <Text style={styles.rowLabel}>{label}</Text>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          secureTextEntry={secure}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={keyboardType ?? 'default'}
        />
      </View>
    </View>
  );
}

// Ekran "Uskoro" za dijelove koji dolaze u kasnijim fazama.
export function ComingSoonScreen({ title, text }: { title: string; text: string }) {
  const styles = useSettingsStyles();
  const router = useRouter();
  return (
    <View style={styles.page}>
      <SettingsHeader title={title} leftIcon="chevron-back" onLeft={() => router.back()} />
      <View style={styles.comingSoon}>
        <Text style={styles.comingSoonText}>{text}</Text>
      </View>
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
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 12,
    },
    roundButton: {
      width: Layout.iconButton,
      height: Layout.iconButton,
      borderRadius: Layout.iconButton / 2,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roundPlaceholder: {
      width: Layout.iconButton,
    },
    headerTitle: {
      fontSize: Type.title,
      fontWeight: '600',
      color: c.text,
      flex: 1,
      textAlign: 'center',
      marginHorizontal: 8,
    },
    section: {
      marginHorizontal: 16,
      marginBottom: 22,
    },
    sectionTitle: {
      fontSize: Type.small,
      color: c.textSecondary,
      marginBottom: 6,
      paddingHorizontal: 6,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: Radius.card,
      overflow: 'hidden',
    },
    footer: {
      fontSize: Type.small,
      color: c.textSecondary,
      paddingHorizontal: 6,
      marginTop: 6,
      lineHeight: 18,
    },
    rowWrap: {
      minHeight: Layout.rowHeight,
    },
    rowBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.separator,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      minHeight: 58,
      paddingVertical: 11,
      gap: 12,
    },
    rowIcon: {
      width: 26,
    },
    rowIconTile: {
      width: 30,
      height: 30,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    connectorsHeading: {
      fontSize: 16,
      fontWeight: '400',
      color: c.text,
      marginHorizontal: 20,
      marginBottom: 8,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.separator,
      marginHorizontal: 20,
      marginVertical: 18,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      fontSize: 18,
      color: c.text,
    },
    rowSubtitle: {
      fontSize: 14,
      color: c.textSecondary,
      marginTop: 2,
    },
    rowValue: {
      fontSize: 17,
      color: c.textSecondary,
      maxWidth: '45%',
    },
    input: {
      flex: 1,
      textAlign: 'right',
      color: c.textSecondary,
      fontSize: Type.body,
      paddingVertical: 10,
      minWidth: 120,
    },
    danger: {
      color: c.danger,
    },
    muted: {
      color: c.textSecondary,
    },
    comingSoon: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    comingSoonText: {
      fontSize: Type.body,
      color: c.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
    },
  });
}
