// Panel s detaljima odgovora (vrijeme, brzina, tokeni, razlog zaustavljanja). Otvara se klikom na odgovor.
// Nije native modal: iscrtava se unutar ekrana da ostane iznad sadržaja.
import { useMemo, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { modelIconFor } from '@/chat/model-icon';
import { modelLabel } from '@/api/models';
import { ModelIcon } from '@/components/model-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import type { MessageMeta } from '@/db/conversations';
import { formatSeconds, formatSpeed, tokensPerSecond } from '@/chat/metrics';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { useTheme } from '@/theme/theme';

interface Props {
  meta: MessageMeta;
  onClose: () => void;
}

// Red u modalu: naziv s lijeve, vrijednost s desne. Opcionalna mala ikona stoji ispred vrijednosti.
function Line({ label, value, styles, icon }: { label: string; value: string; styles: Styles; icon?: ReactNode }) {
  return (
    <View style={styles.line}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.valueRow}>
        {icon}
        <Text style={styles.value}>{value}</Text>
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// Mala ikona modela (ista kao u izboru modela): Gemma i Qwen, a za ostale kocka.
function modelIcon(model: string | null | undefined): ReactNode {
  if (!model) return null;
  const kind = modelIconFor(model);
  if (kind) return <ModelIcon kind={kind} size={14} />;
  return <Ionicons name="cube-outline" size={14} color="#8E8E93" />;
}

export function MessageDetails({ meta, onClose }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const na = t('dNotAvailable');

  const reasonKey: TKey =
    meta.doneReason === 'aborted' ? 'reasonAborted' : meta.doneReason === 'length' ? 'reasonLength' : 'reasonStop';
  const promptSpeed = formatSpeed(tokensPerSecond(meta.promptTokens, meta.promptEvalMs));
  const genSpeed = formatSpeed(tokensPerSecond(meta.completionTokens, meta.evalMs));
  const when = meta.finishedAt ? new Date(meta.finishedAt).toLocaleString() : null;

  return (
    <View style={styles.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('cancel')}>
        <BlurView intensity={35} tint={colors.bg === '#000000' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      </Pressable>
      <View style={styles.panel}>
        {when ? <Text style={styles.when}>{when}</Text> : null}
        <Line label={t('dPromptEval')} value={formatSeconds(meta.promptEvalMs) ?? na} styles={styles} />
        <Line label={t('dPromptSpeed')} value={promptSpeed ?? na} styles={styles} />
        <Line label={t('dGeneration')} value={formatSeconds(meta.evalMs) ?? na} styles={styles} />
        <Line label={t('dSpeed')} value={genSpeed ?? na} styles={styles} />
        <Line label={t('dTokens')} value={String(meta.completionTokens ?? na)} styles={styles} />
        <Line label={t('dFirstToken')} value={formatSeconds(meta.firstTokenMs) ?? na} styles={styles} />
        <View style={styles.divider} />
        <Line label={t('dTotal')} value={formatSeconds(meta.totalMs) ?? na} styles={styles} />
        <Line label={t('dReason')} value={t(reasonKey)} styles={styles} />
        <Line label={t('dModel')} value={meta.model ? modelLabel(meta.model) : na} styles={styles} icon={modelIcon(meta.model)} />
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(0,0,0,0.25)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
      zIndex: 50,
    },
    panel: {
      width: '100%',
      maxWidth: 340,
      backgroundColor: c.surface,
      borderRadius: Radius.card,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 8,
    },
    when: {
      color: c.textSecondary,
      fontSize: Type.small,
      marginBottom: 4,
    },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    label: {
      color: c.textSecondary,
      fontSize: Type.body,
      flexShrink: 1,
    },
    value: {
      color: c.text,
      fontSize: Type.body,
      fontVariant: ['tabular-nums'],
    },
    valueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
      marginVertical: 4,
    },
  });
}
