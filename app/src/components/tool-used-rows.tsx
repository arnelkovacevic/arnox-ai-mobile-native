// Redovi "Korišteno: …" iznad odgovora modela. Jedan red po kategoriji alata. Klik otvara donji prozor
// sa koracima: svaki poziv ima sažetak (npr. "Pronađeno: 2") i stavke, a ulaz i rezultat su sklopivi.
// Podaci su isti kao u historiji razgovora. Prozor je na nivou ekrana chata (ToolDetailProvider),
// a ne unutar ćelije liste: tamo bi ga lista sakrila.
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BottomSheet } from '@/components/bottom-sheet';
import { Radius, Type } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { groupToolUsage, type ToolGroup } from '@/chat/tool-usage';
import { summarizeTool, type KeyValue, type SumKey } from '@/chat/tool-summary';
import { useTheme } from '@/theme/theme';
import type { ToolView } from '@/utils/interfaces';

const GROUP_KEY: Record<ToolGroup, TKey> = {
  time: 'toolUsedTime',
  calendar: 'toolUsedCalendar',
  reminders: 'toolUsedReminders',
  contacts: 'toolUsedContacts',
  location: 'toolUsedLocation',
  mail: 'toolUsedMail',
  excel: 'toolUsedExcel',
  pdf: 'toolUsedPdf',
  csv: 'toolUsedCsv',
  file: 'toolUsedFile',
  web: 'toolUsedWeb',
  generic: 'toolUsedGeneric',
};

// Ikona za svaku kategoriju u koracima prozora.
const GROUP_ICON: Record<ToolGroup, ComponentProps<typeof Ionicons>['name']> = {
  time: 'time-outline',
  calendar: 'calendar-outline',
  reminders: 'list-outline',
  contacts: 'people-outline',
  location: 'location-outline',
  mail: 'mail-outline',
  excel: 'document-text-outline',
  pdf: 'document-text-outline',
  csv: 'document-text-outline',
  file: 'attach-outline',
  web: 'globe-outline',
  generic: 'construct-outline',
};

interface OpenDetail {
  group: ToolGroup;
  tools: ToolView[];
}

interface ToolDetailApi {
  open: (detail: OpenDetail) => void;
}

const ToolDetailContext = createContext<ToolDetailApi>({ open: () => undefined });

// Ekran chata: drži stanje prozora sa detaljima i prikazuje ga iznad ostalog sadržaja.
export function ToolDetailProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<OpenDetail | null>(null);
  return (
    <ToolDetailContext.Provider value={{ open: setDetail }}>
      {children}
      <ToolDetailSheet detail={detail} onClose={() => setDetail(null)} />
    </ToolDetailContext.Provider>
  );
}

// Redovi za jednu poruku ili za tekući odgovor. Klik javlja ekranu koje alate da prikaže.
export function ToolUsedRows({ tools }: { tools: ToolView[] }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { open } = useContext(ToolDetailContext);
  const groups = groupToolUsage(tools);
  if (groups.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {groups.map((g) => (
        <Pressable
          key={g.group}
          style={styles.row}
          onPress={() => open({ group: g.group, tools: g.tools })}
          accessibilityRole="button"
          accessibilityLabel={t(GROUP_KEY[g.group])}>
          {/* Ikona alata (ključ i čekić), kao na referentnoj slici. */}
          <Ionicons name="construct-outline" size={14} color={colors.textSecondary} />
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t(GROUP_KEY[g.group])}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
        </Pressable>
      ))}
    </View>
  );
}

// Donji prozor: jedan korak po pozivu, kao vremenska linija (sažetak, stavke, sklopivi detalji).
function ToolDetailSheet({ detail, onClose }: { detail: OpenDetail | null; onClose: () => void }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Prijevod za sažetke: ključ je iz tool-summary (sum*), parametri idu ravno u i18n.
  const tr = (key: SumKey, vars?: Record<string, string | number>) => t(key as TKey, vars);

  return (
    <BottomSheet
      visible={detail !== null}
      title={detail === null ? '' : t(GROUP_KEY[detail.group])}
      onClose={onClose}>
      {/* Ista ikona alata na vrhu prozora, uz oznaku kategorije. */}
      <View style={styles.sheetHead}>
        <Ionicons name="construct-outline" size={16} color={colors.textSecondary} />
        <Text style={[styles.sheetHeadText, { color: colors.textSecondary }]}>{detail === null ? '' : t(GROUP_KEY[detail.group])}</Text>
      </View>
      {(detail?.tools ?? []).map((tool, index, all) => {
        const summary = summarizeTool(tool, tr);
        const open = expanded[tool.callId] === true;
        const icon = GROUP_ICON[detail?.group ?? 'generic'];
        const last = index === all.length - 1;
        const hasDetails = summary.inputs.length > 0 || summary.output.length > 0 || summary.error !== null;
        return (
          <View key={tool.callId} style={styles.step}>
            {/* Vremenska linija: ikona i vertikalna crta do sljedećeg koraka. */}
            <View style={styles.rail}>
              <Ionicons name={icon} size={18} color={colors.textSecondary} />
              {last ? null : <View style={[styles.line, { backgroundColor: colors.border }]} />}
            </View>
            <View style={styles.stepBody}>
              <Pressable
                style={styles.stepHead}
                onPress={() => hasDetails && setExpanded((e) => ({ ...e, [tool.callId]: !open }))}
                disabled={!hasDetails}
                accessibilityRole="button">
                <Text style={[styles.stepTitle, { color: tool.status === 'error' ? colors.danger : colors.text }]}>{summary.title}</Text>
                {hasDetails ? (
                  <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
                ) : null}
              </Pressable>

              {summary.lines.length > 0 ? (
                <View style={[styles.card, { backgroundColor: colors.surfaceHigh }]}>
                  {summary.lines.map((line, i) => (
                    <View key={`${tool.callId}-${i}`} style={[styles.item, i > 0 && styles.itemBorder, { borderColor: colors.border }]}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>{line.title}</Text>
                      {line.subtitle ? <Text style={[styles.itemSub, { color: colors.textSecondary }]}>{line.subtitle}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}

              {open ? (
                <View style={styles.details}>
                  {summary.inputs.length > 0 ? <KeyValueList title={t('sumInput')} rows={summary.inputs} /> : null}
                  {summary.output.length > 0 ? <KeyValueList title={t('sumOutput')} rows={summary.output} /> : null}
                  {summary.error ? <Text style={[styles.errorText, { color: colors.danger }]}>{summary.error}</Text> : null}
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </BottomSheet>
  );
}

// Parovi "oznaka: vrijednost" za ulaz i rezultat (bez sirovog JSON-a).
function KeyValueList({ title, rows }: { title: string; rows: KeyValue[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.kvBlock}>
      <Text style={[styles.kvTitle, { color: colors.textSecondary }]}>{title}</Text>
      {rows.map((row, i) => (
        <View key={`${row.label}-${i}`} style={styles.kvRow}>
          {row.label ? <Text style={[styles.kvLabel, { color: colors.textSecondary }]}>{row.label}</Text> : null}
          <Text style={[styles.kvValue, { color: colors.text }]} selectable>
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  label: {
    fontSize: Type.small,
    fontWeight: '600',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
    paddingBottom: 12,
  },
  sheetHeadText: {
    fontSize: Type.small,
    fontWeight: '600',
  },
  step: {
    flexDirection: 'row',
    gap: 12,
  },
  rail: {
    alignItems: 'center',
    width: 22,
  },
  line: {
    flex: 1,
    width: StyleSheet.hairlineWidth * 2,
    marginVertical: 4,
  },
  stepBody: {
    flex: 1,
    paddingBottom: 14,
    gap: 8,
  },
  stepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  stepTitle: {
    fontSize: Type.body,
    fontWeight: '600',
    flex: 1,
  },
  card: {
    borderRadius: Radius.card,
    paddingHorizontal: 14,
  },
  item: {
    paddingVertical: 10,
    gap: 2,
  },
  itemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  itemTitle: {
    fontSize: Type.body,
  },
  itemSub: {
    fontSize: Type.small,
  },
  details: {
    gap: 10,
    paddingTop: 2,
  },
  kvBlock: {
    gap: 4,
  },
  kvTitle: {
    fontSize: Type.small,
    fontWeight: '600',
  },
  kvRow: {
    gap: 2,
  },
  kvLabel: {
    fontSize: Type.small,
  },
  kvValue: {
    fontSize: Type.small,
  },
  errorText: {
    fontSize: Type.small,
  },
});
