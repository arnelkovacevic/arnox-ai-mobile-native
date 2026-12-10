// Prikaz osnovnog markdowna u chat porukama. Blokovi koda imaju dugme Kopiraj.
import { memo, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { parseMarkdown, splitInlineStyled, type Align, type Block } from '@/chat/markdown';
import { parseMatch, parseMatchList } from '@/chat/match-card';
import { MatchCard } from '@/components/match-card';
import { MatchList } from '@/components/match-list';
import { useI18n } from '@/i18n';
import { useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';

interface Props {
  text: string;
}

function MarkdownBase({ text }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const blocks = useMemo(() => parseMarkdown(text), [text]);

  return (
    <View style={styles.wrap}>
      {blocks.map((block, index) => {
        if (block.kind === 'paragraph') {
          // Pasus koji je čist JSON u formatu rezultata (model ga napiše bez blok koda) prikazuje se karticom.
          const asMatch = parseMatch(block.text.trim());
          if (asMatch) return <MatchCard key={index} match={asMatch} />;
          return (
            <Text key={index} selectable style={styles.paragraph}>
              <Inline text={block.text} styles={styles} />
            </Text>
          );
        }
        if (block.kind === 'heading') {
          return (
            <Text
              key={index}
              selectable
              style={[styles.headingBase, block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3]}
            >
              <Inline text={block.text} styles={styles} />
            </Text>
          );
        }
        if (block.kind === 'quote') {
          // Citat se prikazuje kao značka (npr. "Moj izbor za programiranje" pod naslovom stavke rang-liste).
          return (
            <View key={index} style={styles.badge}>
              <Text selectable style={styles.badgeText}>
                <Inline text={block.text} styles={styles} />
              </Text>
            </View>
          );
        }
        if (block.kind === 'table') {
          return <TableBlock key={index} table={block} styles={styles} />;
        }
        if (block.kind === 'list') {
          return (
            <View key={index} style={styles.list}>
              {block.items.map((item, i) => (
                <View key={i} style={styles.listItem}>
                  <Text style={styles.bullet}>{block.ordered ? `${i + 1}.` : '•'}</Text>
                  <Text selectable style={styles.listText}>
                    <Inline text={item} styles={styles} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        // Blok ```match (ili JSON u formatu rezultata, npr. kad model ne označi jezik) je kartica rezultata.
        // Neispravan JSON ostaje kao obični kod.
        if (block.lang === 'match' || block.lang === 'json' || block.lang === '') {
          const match = parseMatch(block.code);
          if (match) return <MatchCard key={index} match={match} />;
        }
        // Blok ```matches (JSON niz utakmica) je lista rezultata, npr. svi rezultati jednog dana.
        if (block.lang === 'matches' || block.lang === 'json' || block.lang === '') {
          const items = parseMatchList(block.code);
          if (items) return <MatchList key={index} items={items} />;
        }
        return <CodeBlock key={index} lang={block.lang} code={block.code} styles={styles} />;
      })}
    </View>
  );
}

function Inline({ text, styles }: { text: string; styles: Styles }) {
  return (
    <>
      {splitInlineStyled(text).map((seg, i) =>
        seg.code ? (
          <Text key={i} style={styles.inlineCode}>
            {seg.text}
          </Text>
        ) : seg.bold ? (
          <Text key={i} style={styles.bold}>
            {seg.text}
          </Text>
        ) : seg.italic ? (
          <Text key={i} style={styles.italic}>
            {seg.text}
          </Text>
        ) : (
          <Text key={i}>{seg.text}</Text>
        )
      )}
    </>
  );
}

// Tabela se skroluje vodoravno kad kolone ne stanu na ekran. Svaka kolona ima najmanju širinu,
// pa se tekst lomi unutar ćelije, a tabela se proširuje do ruba ekrana kad ima mjesta.
// Širina kolone prati dužinu sadržaja (kao na slici 56): kraća kolona dobija manje mjesta.
// Težina je dužina najdužeg teksta u koloni, ograničena na raspon 6 do 40 znakova.
function columnWeights(table: Extract<Block, { kind: 'table' }>): number[] {
  return table.header.map((_, c) => {
    const longest = [table.header[c] ?? '', ...table.rows.map((r) => r[c] ?? '')].reduce(
      (max, cell) => Math.max(max, cell.replace(/[*_`]/g, '').length),
      0
    );
    return Math.min(Math.max(longest, 6), 40);
  });
}

function TableBlock({ table, styles }: { table: Extract<Block, { kind: 'table' }>; styles: Styles }) {
  const weights = useMemo(() => columnWeights(table), [table]);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tableScroll}
      contentContainerStyle={styles.tableContent}
    >
      <View style={styles.table}>
        <TableRow cells={table.header} align={table.align} weights={weights} header styles={styles} />
        {table.rows.map((row, r) => (
          <TableRow key={r} cells={row} align={table.align} weights={weights} styles={styles} />
        ))}
      </View>
    </ScrollView>
  );
}

// Bez navedenog poravnanja tekst je centriran; eksplicitno (:---, ---:) ima prednost.
function TableRow({
  cells,
  align,
  weights,
  header,
  styles,
}: {
  cells: string[];
  align: (Align | null)[];
  weights: number[];
  header?: boolean;
  styles: Styles;
}) {
  return (
    <View style={[styles.tableRow, header && styles.tableHeaderRow]}>
      {cells.map((cell, c) => (
        <View key={c} style={[styles.tableCell, { flex: weights[c] ?? 1 }]}>
          <Text
            selectable
            style={[styles.tableText, header && styles.tableHeaderText, { textAlign: align[c] ?? 'center' }]}
          >
            <Inline text={cell} styles={styles} />
          </Text>
        </View>
      ))}
    </View>
  );
}

function CodeBlock({ lang, code, styles }: { lang: string; code: string; styles: Styles }) {
  const { t } = useI18n();
  const toast = useToast();
  const copy = async () => {
    await Clipboard.setStringAsync(code);
    toast.show(t('chatCopied'));
  };
  return (
    <View style={styles.codeBox}>
      <View style={styles.codeHeader}>
        <Text style={styles.codeLang}>{lang || 'kod'}</Text>
        <Pressable onPress={copy} hitSlop={8} accessibilityLabel={t('chatCopy')}>
          <Text style={styles.copy}>{t('chatCopy')}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text selectable style={styles.code}>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

export const Markdown = memo(MarkdownBase);

function makeStyles(c: Palette) {
  return StyleSheet.create({
    wrap: {
      gap: 16,
    },
    paragraph: {
      color: c.text,
      fontSize: Type.body + 0.4,
      lineHeight: 23.8,
    },
    list: {
      gap: 4,
    },
    listItem: {
      flexDirection: 'row',
      gap: 8,
    },
    bullet: {
      color: c.text,
      fontSize: Type.body + 0.4,
      lineHeight: 23.8,
      width: 22,
    },
    listText: {
      flex: 1,
      color: c.text,
      fontSize: Type.body + 0.4,
      lineHeight: 23.8,
    },
    headingBase: {
      color: c.text,
      fontWeight: '700',
      marginTop: 4,
    },
    h1: {
      fontSize: Type.large + 4,
      lineHeight: 30,
    },
    h2: {
      fontSize: Type.large + 1,
      lineHeight: 26,
    },
    h3: {
      fontSize: Type.large,
      lineHeight: 26,
    },
    badge: {
      alignSelf: 'flex-start' as const,
      backgroundColor: c.surfaceHigh,
      borderRadius: Radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    badgeText: {
      color: c.accent,
      fontSize: Type.small + 1,
      fontWeight: '600',
    },
    tableScroll: {
      marginVertical: 2,
    },
    tableContent: {
      minWidth: '100%' as const,
    },
    table: {
      minWidth: '100%' as const,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: c.separator,
    },
    tableRow: {
      flexDirection: 'row' as const,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: c.separator,
    },
    tableHeaderRow: {
      backgroundColor: c.surface,
    },
    tableCell: {
      minWidth: 96,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    tableText: {
      color: c.text,
      fontSize: Type.small + 1,
      lineHeight: 19,
    },
    tableHeaderText: {
      fontWeight: '700',
    },
    bold: {
      fontWeight: '700',
    },
    italic: {
      fontStyle: 'italic',
    },
    inlineCode: {
      fontFamily: 'Menlo',
      backgroundColor: c.surfaceHigh,
      color: c.text,
      fontSize: 14,
    },
    codeBox: {
      backgroundColor: c.surface,
      borderRadius: Radius.button,
      overflow: 'hidden',
    },
    codeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: c.surfaceHigh,
    },
    codeLang: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    copy: {
      color: c.accent,
      fontSize: Type.small,
      fontWeight: '600',
    },
    code: {
      fontFamily: 'Menlo',
      color: c.text,
      fontSize: 14,
      lineHeight: 20,
      padding: 12,
    },
  });
}
