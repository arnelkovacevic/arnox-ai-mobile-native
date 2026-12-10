// Prikaz osnovnog markdowna u chat porukama. Blokovi koda imaju dugme Kopiraj.
import { memo, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { parseMarkdown, splitInlineStyled } from '@/chat/markdown';
import { parseMatch } from '@/chat/match-card';
import { MatchCard } from '@/components/match-card';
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
