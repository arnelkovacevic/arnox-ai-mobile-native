// Sistem i motor: stanje Maca na kojem radi server (procesor, memorija, disk), uređaj i modeli koje ima.
// "Ažuriranje u realnom vremenu" osvježava na 5 sekundi dok je ekran otvoren i isključeno je zadano.
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';
import { Section, SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { ModelIcon } from '@/components/model-icons';
import { modelIconFor } from '@/chat/model-icon';
import { fetchSystemDetails, fetchSystemStats, type SystemDetails, type SystemStats } from '@/api/system';
import { CenteredDialog } from '@/components/centered-dialog';
import { uptimeParts } from '@/format/uptime';
import { fetchModels, type ModelsResult } from '@/api/models';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { CPU_PURPLE, USAGE_OK, gbValue, percentOf, usageColor } from '@/format/usage';
import { deviceImageFor } from '@/components/device-images';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Koliko često se osvježava kad je uključeno ažuriranje u realnom vremenu.
const LIVE_MS = 5000;

export default function SystemSettings() {
  const router = useRouter();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useMemo(() => makeStyles(colors), [colors]);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [models, setModels] = useState<ModelsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  // Detalji uređaja u modalu: učitavaju se kad se modal otvori.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [details, setDetails] = useState<SystemDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const openDetails = () => {
    setDetailsOpen(true);
    setDetailsLoading(true);
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      const d = url && token ? await fetchSystemDetails(url, token) : null;
      setDetails(d);
      setDetailsLoading(false);
    })();
  };

  // Jedno očitavanje pri otvaranju (uređaj i modeli); uživo se ponavlja samo stanje dok je uključeno i ekran otvoren.
  useEffect(() => {
    let alive = true;
    const load = async (withModels: boolean) => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) {
        if (alive) setLoading(false);
        return;
      }
      const s = await fetchSystemStats(url, token);
      const m = withModels ? await fetchModels(url, token) : null;
      if (!alive) return;
      setStats(s);
      if (m) setModels(m);
      setLoading(false);
    };
    void load(true);
    if (!live) {
      return () => {
        alive = false;
      };
    }
    const timer = setInterval(() => void load(false), LIVE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [live]);

  // Kartica: naslov, ikona (desno) i vrijednost; traka ako je zadan procenat.
  const card = (title: string, value: string, sub: string, percent: number | null, barColor: string, icon: ReactNode) => (
    <View style={local.card}>
      <View style={local.cardTitleRow}>
        <Text style={local.cardTitle}>{title}</Text>
        {icon}
      </View>
      <Text style={local.cardValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={local.cardSub}>{sub}</Text> : null}
      {percent !== null ? (
        <View style={local.track}>
          <View style={[local.fill, { width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: barColor }]} />
        </View>
      ) : null}
    </View>
  );

  // Red u modalu detalja: ikona, naziv i vrijednost (opcioni podnaslov).
  const detailRow = (icon: IconName | 'gpu', label: string, value: string, sub: string, last: boolean) => (
    <View key={label} style={[local.detailRow, !last && local.detailRowDivider]}>
      {icon === 'gpu' ? (
        <MaterialCommunityIcons name="expansion-card" size={20} color={colors.text} />
      ) : (
        <Ionicons name={icon} size={18} color={colors.text} />
      )}
      <View style={local.detailText}>
        <Text style={local.detailLabel}>{label}</Text>
        <Text style={local.detailValue} numberOfLines={1}>{value}</Text>
        {sub ? <Text style={local.cardSub}>{sub}</Text> : null}
      </View>
    </View>
  );

  const cpuPercent = stats ? stats.cpuPercent : 0;
  const ramPercent = stats ? percentOf(stats.ramUsedBytes, stats.ramTotalBytes) : 0;
  const diskPercent = stats ? percentOf(stats.diskUsedBytes, stats.diskTotalBytes) : 0;
  const installed = models?.ok ? models.models : [];

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navSystem')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <CenteredDialog visible={detailsOpen} title={t('detailsTitle')} onClose={() => setDetailsOpen(false)}>
        {detailsLoading ? (
          <ActivityIndicator color={colors.textSecondary} style={{ marginVertical: 24 }} />
        ) : details === null ? (
          <Text style={local.empty}>{t('archiveNoServer')}</Text>
        ) : (
          <View style={local.detailsWrap}>
            {details.device && deviceImageFor(details.device.model) !== null ? (
              <Image source={deviceImageFor(details.device.model) as number} style={local.detailsImage} resizeMode="contain" />
            ) : (
              <Ionicons name="laptop-outline" size={56} color={colors.text} />
            )}
            <Text style={local.detailsName}>{details.device?.name ?? '—'}</Text>
            <Text style={local.cardSub}>{details.device?.model ?? ''}</Text>

            <View style={local.detailsList}>
              {detailRow('hardware-chip-outline', t('systemCpu'), `${details.device?.cpu ?? '—'}`, t('systemCores', { n: String(details.cores), ghz: details.cpuGhz !== null ? String(details.cpuGhz) : '—' }), false)}
              {detailRow('layers-outline', t('systemRam'), details.device ? `${details.device.ramGb} GB` : '—', '', false)}
              {detailRow('gpu', t('gpuLabel'), t('gpuUnavailable'), t('systemNoGpu'), false)}
              {detailRow('logo-apple', t('detailMacos'), details.osVersion ?? '—', '', false)}
              {detailRow('time-outline', t('detailUptime'), (() => {
                const u = uptimeParts(details.uptimeSeconds);
                return t('detailUptimeFmt', { d: String(u.d), h: String(u.h) });
              })(), '', false)}
              {detailRow('cube-outline', t('detailOllama'), details.ollamaVersion ? t('detailOllamaValue', { version: details.ollamaVersion, n: String(details.modelsCount ?? 0) }) : t('detailUnavailable'), '', false)}
              {detailRow('mic-outline', t('detailVoice'), details.voiceReady ? t('voiceStatusReady') : t('voiceStatusNotReady'), '', true)}
            </View>
          </View>
        )}
      </CenteredDialog>

      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={t('systemLiveHint')}>
          <View style={local.toggleRow}>
            <Text style={local.toggleLabel}>{t('systemLive')}</Text>
            <Switch value={live} onValueChange={setLive} trackColor={{ false: colors.surfaceHigh, true: colors.accent }} thumbColor="#FFFFFF" />
          </View>
        </Section>

        {loading ? (
          <ActivityIndicator color={colors.textSecondary} style={{ marginTop: 24 }} />
        ) : stats === null ? (
          <Text style={local.empty}>{t('archiveNoServer')}</Text>
        ) : (
          <>
            <View style={local.grid}>
              {card(t('systemCpu'), `${stats.cpuPercent}%`, t('systemCores', { n: String(stats.cores), ghz: stats.cpuModelGhz !== null ? String(stats.cpuModelGhz) : '—' }), cpuPercent, CPU_PURPLE, <Ionicons name="hardware-chip-outline" size={18} color={colors.textSecondary} />)}
              {card(
                t('systemRam'),
                t('systemSlash', { used: `${gbValue(stats.ramUsedBytes, 1024)} GB`, total: `${gbValue(stats.ramTotalBytes, 1024)} GB` }),
                `${ramPercent}%`,
                ramPercent,
                usageColor(ramPercent),
                <Ionicons name="layers-outline" size={18} color={colors.textSecondary} />
              )}
              {card(
                t('systemDisk'),
                t('systemSlash', { used: `${gbValue(stats.diskUsedBytes, 1000)} GB`, total: `${gbValue(stats.diskTotalBytes, 1000)} GB` }),
                `${diskPercent}%`,
                diskPercent,
                usageColor(diskPercent),
                <MaterialCommunityIcons name="harddisk" size={18} color={colors.textSecondary} />
              )}
              {card(t('gpuLabel'), t('gpuUnavailable'), t('systemNoGpu'), null, CPU_PURPLE, <MaterialCommunityIcons name="expansion-card" size={18} color={colors.textSecondary} />)}
            </View>

            {stats.device ? (
              <View style={[local.frame, { borderColor: 'rgba(142,92,246,0.55)' }]}>
                <View style={local.frameHead}>
                  <Ionicons name="laptop-outline" size={22} color={CPU_PURPLE} />
                  <View style={local.frameHeadText}>
                    <Text style={local.frameTitle}>{t('systemDevice')}</Text>
                    <Text style={local.cardSub}>{t('systemDeviceHint')}</Text>
                  </View>
                </View>
                <Pressable style={[local.innerRow, { padding: 10 }]} onPress={openDetails} accessibilityRole="button">
                  {deviceImageFor(stats.device.model) !== null ? (
                    <Image source={deviceImageFor(stats.device.model) as number} style={local.deviceImage} resizeMode="contain" />
                  ) : (
                    <Ionicons name="laptop-outline" size={28} color={colors.text} />
                  )}
                  <View style={local.deviceText}>
                    <View style={local.nameRow}>
                      <Text style={local.deviceName} numberOfLines={1}>{stats.device.name}</Text>
                      <Ionicons name="checkmark-circle" size={14} color={USAGE_OK} />
                    </View>
                    <Text style={local.deviceSub} numberOfLines={1}>{t('systemDeviceSpecs', { cpu: stats.device.cpu, ram: String(stats.device.ramGb) })}</Text>
                  </View>
                  <View style={[local.chip, { borderColor: CPU_PURPLE }]}>
                    <Text style={[local.chipText, { color: CPU_PURPLE }]}>{t('deviceActive')}</Text>
                  </View>
                </Pressable>
              </View>
            ) : null}
          </>
        )}

        {installed.length > 0 ? (
          <View style={[local.frame, local.frameModels, { borderColor: 'rgba(48,209,88,0.55)' }]}>
            <View style={local.frameHead}>
              <Ionicons name="sparkles-outline" size={22} color={USAGE_OK} />
              <View style={local.frameHeadText}>
                <Text style={local.frameTitle}>{t('systemModelsHere')}</Text>
                <Text style={local.cardSub}>{t('systemModelsHereHint')}</Text>
              </View>
            </View>
            {installed.map((m) => {
              const kind = modelIconFor(m.name);
              return (
                <View key={m.name} style={local.modelRow}>
                  <View style={local.modelIconTile}>
                    {kind ? <ModelIcon kind={kind} size={22} /> : <Ionicons name="cube-outline" size={22} color={colors.icon} />}
                  </View>
                  <Text style={local.modelName} numberOfLines={1}>{m.name}</Text>
                  <View style={[local.chip, local.chipSmall, { borderColor: 'rgba(48,209,88,0.35)', backgroundColor: 'rgba(48,209,88,0.08)' }]}>
                    <Ionicons name="checkmark-circle" size={11} color={USAGE_OK} />
                    <Text style={[local.chipTextSmall, { color: USAGE_OK }]}>{t('modelAvailable')}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
    },
    toggleLabel: {
      fontSize: 17,
      color: c.text,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      paddingHorizontal: 16,
      marginTop: 8,
    },
    card: {
      width: '47%',
      borderRadius: 22,
      backgroundColor: c.surface,
      padding: 14,
      minHeight: 124,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cardTitle: {
      fontSize: 13,
      color: c.textSecondary,
    },
    cardValue: {
      fontSize: 15,
      fontWeight: '600',
      color: c.text,
      marginTop: 4,
    },
    cardSub: {
      fontSize: 12,
      color: c.textSecondary,
      marginTop: 2,
    },
    track: {
      height: 6,
      borderRadius: 3,
      backgroundColor: c.surfaceHigh,
      marginTop: 12,
      overflow: 'hidden',
    },
    fill: {
      height: 6,
      borderRadius: 3,
    },
    deviceText: {
      flex: 1,
    },
    deviceName: {
      fontSize: 15,
      fontWeight: '600',
      color: c.text,
    },
    frame: {
      marginHorizontal: 16,
      marginTop: 14,
      borderWidth: 1,
      borderRadius: 24,
      padding: 14,
      gap: 12,
    },
    frameModels: {
      marginBottom: 8,
    },
    frameHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    frameHeadText: {
      flex: 1,
    },
    frameTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: c.text,
    },
    innerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 18,
      backgroundColor: c.surface,
      padding: 14,
    },
    deviceImage: {
      width: 60,
      height: 37,
    },
    deviceSub: {
      fontSize: 11,
      color: c.textSecondary,
      marginTop: 6,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
    },
    modelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 18,
      backgroundColor: c.surface,
      padding: 12,
    },
    modelIconTile: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surfaceHigh,
    },
    modelName: {
      flex: 1,
      fontSize: 14,
      color: c.text,
    },
    chipSmall: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      gap: 3,
    },
    chipTextSmall: {
      fontSize: 10,
      fontWeight: '500',
    },
    detailsWrap: {
      alignItems: 'center',
      gap: 6,
      paddingBottom: 4,
    },
    detailsImage: {
      width: 120,
      height: 74,
      marginBottom: 2,
    },
    detailsName: {
      fontSize: 19,
      fontWeight: '600',
      color: c.text,
    },
    detailsList: {
      alignSelf: 'stretch',
      marginTop: 10,
      borderRadius: 18,
      backgroundColor: c.surface,
      paddingHorizontal: 14,
    },
    detailRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
    },
    detailRowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.separator,
    },
    detailText: {
      flex: 1,
    },
    detailLabel: {
      fontSize: 12,
      color: c.textSecondary,
    },
    detailValue: {
      fontSize: 15,
      fontWeight: '500',
      color: c.text,
      marginTop: 1,
    },
    empty: {
      textAlign: 'center',
      color: c.textSecondary,
      marginTop: 40,
      fontSize: 16,
    },
  });
}
